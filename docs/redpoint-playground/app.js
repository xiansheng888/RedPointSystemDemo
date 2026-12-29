(function () {
    'use strict';

    // 与 RedPointSystem.cs / RedPointConst.cs 对应的红点树路径（包含父节点）。
    const TREE_PATHS = [
        'Main',
        'Main.Mail',
        'Main.Mail.System',
        'Main.Mail.Team',
        'Main.Mail.Alliance',
        'Main.Task',
        'Main.Alliacne'
    ];

    const NODE_CN = {
        'Main': '主界面',
        'Main.Mail': '邮件',
        'Main.Mail.System': '系统邮件',
        'Main.Mail.Team': '队伍邮件',
        'Main.Mail.Alliance': '联盟邮件',
        'Main.Task': '任务',
        'Main.Alliacne': '联盟'
    };

    const LEAF_ACTIONS = [
        {
            path: 'Main.Mail.System',
            icon: '✉️',
            title: '系统邮件',
            plusReason: '收到一封系统邮件',
            minusReason: '阅读一封系统邮件'
        },
        {
            path: 'Main.Mail.Team',
            icon: '👥',
            title: '队伍邮件',
            plusReason: '收到一封队伍邮件',
            minusReason: '阅读一封队伍邮件'
        },
        {
            path: 'Main.Mail.Alliance',
            icon: '🤝',
            title: '联盟邮件',
            plusReason: '收到一封联盟邮件',
            minusReason: '阅读一封联盟邮件'
        },
        {
            path: 'Main.Task',
            icon: '🏁',
            title: '任务',
            plusReason: '完成一个新任务',
            minusReason: '领取任务奖励'
        },
        {
            path: 'Main.Alliacne',
            icon: '🛡️',
            title: '联盟',
            plusReason: '联盟来了新动态',
            minusReason: '查看了联盟动态'
        }
    ];

    // 哪一个 UI 角标订阅了哪一个红点节点。
    const UI_SUBSCRIPTIONS = [
        { key: 'mainMail', path: 'Main.Mail', label: '主界面 · 邮件角标', icon: '✉️' },
        { key: 'mainTask', path: 'Main.Task', label: '主界面 · 任务角标', icon: '🏁' },
        { key: 'mainAlliance', path: 'Main.Alliacne', label: '主界面 · 联盟角标', icon: '🛡️' },
        { key: 'mailSystem', path: 'Main.Mail.System', label: '邮件界面 · 系统邮件', icon: '💬' },
        { key: 'mailTeam', path: 'Main.Mail.Team', label: '邮件界面 · 队伍邮件', icon: '👥' },
        { key: 'mailAlliance', path: 'Main.Mail.Alliance', label: '邮件界面 · 联盟邮件', icon: '🤝' }
    ];

    const ROLES = {
        data: {
            icon: '📣',
            layer: '数据层',
            name: '派单员',
            duty: '报告哪个叶节点变了、变了多少',
            color: '#4263eb',
            soft: '#e9edff'
        },
        dispatch: {
            icon: '🎛️',
            layer: '红点系统',
            name: '调度员',
            duty: '去重、排序、按帧轮询',
            color: '#b97406',
            soft: '#fff2d7'
        },
        tree: {
            icon: '🌳',
            layer: '红点树',
            name: '记账员',
            duty: '叶节点加增量，父节点求总和',
            color: '#0f8f7e',
            soft: '#e0f5f1'
        },
        ui: {
            icon: '🖥️',
            layer: 'UI 层',
            name: '展示员',
            duty: '收到通知后刷新红点角标',
            color: '#d33e44',
            soft: '#fde8e6'
        }
    };

    const LOG_TAGS = {
        data: '数据层',
        dispatch: '调度中心',
        tree: '红点树',
        ui: 'UI 层',
        system: '初始化'
    };

    const SCENARIOS = {
        merge: {
            interval: 1,
            apply: function () {
                triggerLeaf('Main.Mail.System', 1, '收到第一封系统邮件');
                triggerLeaf('Main.Mail.System', 1, '又收到一封系统邮件');
            },
            narration: '同一封叶子的两次 +1 合并成了 +2：清单里只有一个 System，没有塞进两个重复任务。'
        },
        dedup: {
            interval: 1,
            apply: function () {
                triggerLeaf('Main.Mail.System', 1, '收到一封系统邮件');
                triggerLeaf('Main.Mail.Team', 1, '收到一封队伍邮件');
            },
            narration: '系统邮件和队伍邮件同时到达：它们的父节点 Mail 只排了一次。接下来按 depth 从深到浅，逐个处理。'
        },
        zero: {
            interval: 1,
            apply: function () {
                triggerLeaf('Main.Mail.System', 1, '收到一封系统邮件');
                triggerLeaf('Main.Mail.System', -1, '马上又读了这封系统邮件');
            },
            narration: 'System 累计 +1 又 −1，净增量是 0。叶节点仍会通知一次；Mail、Main 汇总后数量没变，所以它们保持安静。'
        },
        slow: {
            interval: 3,
            apply: function () {
                triggerLeaf('Main.Mail.System', 1, '收到一封系统邮件');
                triggerLeaf('Main.Mail.Team', 1, '收到一封队伍邮件');
            },
            narration: '现在改成每 3 帧才轮询一次：每个节点要多等两帧，但结果仍然一样正确。'
        }
    };

    const MAX_INTERVAL = 6;
    const els = {};
    let timerId = null;
    let logSeq = 0;

    const state = {
        nodes: new Map(),
        rootId: 'Main',
        queue: [],
        queued: new Set(),
        pending: new Map(),
        frame: 0,
        frameCounter: 0,
        intervalFrames: 1,
        speedMs: 800,
        running: false,
        logs: [],
        uiDisplay: new Map(),
        narration: {
            role: 'dispatch',
            text: '小调已经就位。点左边的 ＋1 让派单员发一条消息，或者直接点「播放」。'
        },
        activeRoles: new Set(['dispatch']),
        lastProcessed: null,
        lastPollResult: null,
        triggerCount: 0,
        uiRefreshCount: 0
    };

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatDelta(value) {
        return value > 0 ? '+' + value : String(value);
    }

    function prefersReducedMotion() {
        return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function cacheElements() {
        [
            'playPauseBtn', 'playIcon', 'playLabel', 'stepBtn', 'resetBtn',
            'runStatus', 'runStatusText', 'intervalRange', 'intervalValue',
            'speedOptions', 'rolesStrip', 'leafRows', 'scenarioButtons',
            'queueList', 'clockRow', 'treeList', 'uiScreens', 'narrationBox', 'eventLog'
        ].forEach(function (id) {
            els[id] = document.getElementById(id);
        });
    }

    function buildNodes() {
        state.nodes.clear();
        TREE_PATHS.forEach(function (path) {
            const segments = path.split('.');
            const parentPath = segments.length > 1 ? segments.slice(0, -1).join('.') : null;
            const node = {
                id: path,
                name: segments[segments.length - 1],
                cn: NODE_CN[path] || segments[segments.length - 1],
                depth: segments.length - 1,
                parent: parentPath,
                children: [],
                pointNum: 0
            };
            state.nodes.set(path, node);
            if (parentPath) {
                const parent = state.nodes.get(parentPath);
                if (parent) {
                    parent.children.push(path);
                }
            }
        });
    }

    function addLog(role, text) {
        state.logs.push({
            id: ++logSeq,
            role: role,
            frame: state.frame,
            text: text
        });
        if (state.logs.length > 110) {
            state.logs.splice(0, state.logs.length - 110);
        }
    }

    function logRegistration() {
        addLog('system', '初始化红点树：创建根节点 Main（depth 0）');
        TREE_PATHS.slice(1).forEach(function (path) {
            const node = state.nodes.get(path);
            const kind = node.children.length > 0 ? '父节点' : '叶节点';
            addLog('system', '注册节点 ' + path + ' · ' + kind + ' · depth ' + node.depth);
        });
        UI_SUBSCRIPTIONS.forEach(function (sub) {
            addLog('ui', 'UI 注册监听：' + sub.label + ' → ' + sub.path);
        });
    }

    function syncUIDisplayFromNodes() {
        UI_SUBSCRIPTIONS.forEach(function (sub) {
            state.uiDisplay.set(sub.key, state.nodes.get(sub.path).pointNum);
        });
    }

    function stopTimer() {
        if (timerId !== null) {
            clearTimeout(timerId);
            timerId = null;
        }
    }

    function scheduleNextFrame() {
        stopTimer();
        if (!state.running) {
            return;
        }
        timerId = setTimeout(function () {
            timerId = null;
            if (!state.running) {
                return;
            }
            advanceFrame();
            if (state.running) {
                scheduleNextFrame();
            }
        }, state.speedMs);
    }

    function insertIntoQueue(node) {
        let index = 0;
        while (index < state.queue.length) {
            const other = state.nodes.get(state.queue[index]);
            if (other.depth >= node.depth) {
                index++;
            } else {
                break;
            }
        }
        state.queue.splice(index, 0, node.id);
    }

    function framesUntilNextPoll() {
        if (state.frameCounter === 0) {
            return state.intervalFrames;
        }
        return Math.max(1, state.intervalFrames - state.frameCounter);
    }

    function triggerLeaf(path, delta, reason) {
        const node = state.nodes.get(path);
        if (!node || node.children.length > 0) {
            return false;
        }

        const hadPending = state.pending.has(path);
        const previous = hadPending ? state.pending.get(path) : 0;
        const logicalBefore = node.pointNum + previous;
        if (delta < 0 && logicalBefore + delta < 0) {
            state.activeRoles = new Set(['data']);
            state.narration = {
                role: 'data',
                text: '没有未读红点可减了，业务层先拦住了这一步。'
            };
            renderAll();
            return false;
        }

        state.triggerCount += 1;
        addLog('data', (reason || '业务事件') + ' → SetInvoke("' + path + '", ' + formatDelta(delta) + ')');

        if (hadPending) {
            addLog(
                'dispatch',
                node.name + ' 还在队列里：待处理增量 ' + formatDelta(previous) + ' + (' + formatDelta(delta) + ') = ' +
                    formatDelta(previous + delta) + '，只合并，不重复入队'
            );
        }
        state.pending.set(path, previous + delta);

        const added = [];
        const duplicates = [];
        let alreadyQueued = false;
        let current = node;
        while (current) {
            if (alreadyQueued || state.queued.has(current.id)) {
                alreadyQueued = true;
                duplicates.push(current);
            } else {
                state.queued.add(current.id);
                insertIntoQueue(current);
                added.push(current);
            }
            current = current.parent ? state.nodes.get(current.parent) : null;
        }

        if (added.length > 0) {
            addLog('dispatch', '入队（按 depth 降序插入）：' + added.map(function (item) {
                return item.name + '(depth ' + item.depth + ')';
            }).join(' → '));
        }
        if (duplicates.length > 0) {
            addLog('dispatch', '去重：' + duplicates.map(function (item) {
                return item.name + '(depth ' + item.depth + ')';
            }).join('、') + ' 已在队列中，不重复入队');
        }

        let narrationText;
        if (added.length === 0) {
            narrationText = '这条消息的叶子和上级都已经在清单里，我只合并了增量（现在待处理 ' +
                formatDelta(previous + delta) + '），不会重复排队。';
        } else if (duplicates.length > 0) {
            narrationText = '清单更新：' + added.map(function (item) { return item.name; }).join('、') +
                ' 新入队并插到前面；' + duplicates.map(function (item) { return item.name; }).join('、') +
                ' 已经在队里，不重复排。depth 大的会先出队。';
        } else {
            narrationText = '收到！' + added.map(function (item) {
                return item.name + '(depth ' + item.depth + ')';
            }).join(' → ') + ' 依次入队。队列按 depth 从大到小排，接下来由轮询逐个处理。';
        }

        state.activeRoles = new Set(['data', 'dispatch']);
        state.narration = { role: 'dispatch', text: narrationText };
        renderAll();
        animateQueueAdds(added.map(function (item) { return item.id; }));
        return true;
    }

    function notifySubscribers(node, subKeys) {
        subKeys.forEach(function (key) {
            state.uiDisplay.set(key, node.pointNum);
        });
        state.uiRefreshCount += subKeys.length;
        return subKeys.length;
    }

    function processNextNode() {
        const nodeId = state.queue.shift();
        state.queued.delete(nodeId);
        const node = state.nodes.get(nodeId);
        const subKeys = UI_SUBSCRIPTIONS.filter(function (sub) {
            return sub.path === node.id;
        }).map(function (sub) { return sub.key; });

        addLog('dispatch', '轮询：出队队首 ' + node.name + '（depth ' + node.depth + '）');

        let notifiedKeys = [];
        if (node.children.length === 0) {
            const delta = state.pending.has(node.id) ? state.pending.get(node.id) : 0;
            state.pending.delete(node.id);
            node.pointNum += delta;
            addLog('tree', '叶节点 ' + node.name + ' 应用增量 ' + formatDelta(delta) + ' → pointNum = ' + node.pointNum);

            if (subKeys.length > 0) {
                notifySubscribers(node, subKeys);
                notifiedKeys = subKeys;
                addLog('ui', '叶节点通知 ' + subKeys.length + ' 个订阅者刷新角标' +
                    (delta === 0 ? '（增量为 0 也会通知）' : ''));
            } else {
                addLog('ui', '没有 UI 订阅者；叶节点仍会执行通知');
            }

            state.lastProcessed = {
                id: node.id,
                kind: 'leaf',
                delta: delta,
                changed: true,
                notified: subKeys.length,
                frame: state.frame
            };
            state.narration = {
                role: 'tree',
                text: '轮到叶节点 ' + node.name + ' 啦（depth ' + node.depth + '）。我把它累计的增量 ' +
                    formatDelta(delta) + ' 加到原值上，现在是 ' + node.pointNum + '；然后通知订阅它的界面刷新。' +
                    (delta === 0 ? ' 注意：增量为 0 时叶节点仍然会通知，但父节点如果汇总不变就不会打扰 UI。' : '')
            };
            state.activeRoles = new Set(subKeys.length > 0 ? ['tree', 'ui'] : ['tree']);
        } else {
            const oldValue = node.pointNum;
            const parts = node.children.map(function (childId) {
                const child = state.nodes.get(childId);
                return child.name + '(' + child.pointNum + ')';
            });
            const sum = node.children.reduce(function (total, childId) {
                return total + state.nodes.get(childId).pointNum;
            }, 0);
            const changed = sum !== oldValue;

            if (changed) {
                node.pointNum = sum;
                if (subKeys.length > 0) {
                    notifySubscribers(node, subKeys);
                    notifiedKeys = subKeys;
                }
            }

            addLog(
                'tree',
                '父节点 ' + node.name + ' 重新求和：' + parts.join(' + ') + ' = ' + sum + '；' +
                    (changed ? '原值 ' + oldValue + ' → 新值 ' + sum + '，数量变化' : '与原值 ' + oldValue + ' 相同，数量没变')
            );

            if (changed) {
                if (subKeys.length > 0) {
                    addLog('ui', '数量变化 → 通知 ' + subKeys.length + ' 个订阅者刷新角标');
                } else {
                    addLog('ui', '数量变化，但没有 UI 订阅者；仅更新节点数值');
                }
                state.narration = {
                    role: 'tree',
                    text: node.name + ' 是父节点（depth ' + node.depth + '），要等子节点先更新。现在 ' +
                        parts.join(' + ') + ' = ' + sum + '，和原来的 ' + oldValue + ' 不一样，所以我算出新值并通知展示员。'
                };
                state.activeRoles = new Set(subKeys.length > 0 ? ['tree', 'ui'] : ['tree']);
            } else {
                addLog('ui', '数量未变 → 不通知 UI（' + node.name + ' 仍会正常出队）');
                state.narration = {
                    role: 'tree',
                    text: node.name + ' 是父节点（depth ' + node.depth + '）。我把孩子们重新加了一遍：' +
                        parts.join(' + ') + ' = ' + sum + '，和原来的 ' + oldValue + ' 一样。既然数量没变，就不通知 UI，保持安静。'
                };
                state.activeRoles = new Set(['tree']);
            }

            state.lastProcessed = {
                id: node.id,
                kind: 'parent',
                oldValue: oldValue,
                value: node.pointNum,
                changed: changed,
                notified: subKeys.length,
                frame: state.frame
            };
        }

        state.lastPollResult = {
            frame: state.frame,
            empty: false,
            id: node.id,
            name: node.name,
            depth: node.depth
        };

        renderAll();
        animateProcessing(node.id, notifiedKeys);
    }

    function advanceFrame() {
        state.frame += 1;
        state.frameCounter += 1;

        if (state.frameCounter >= state.intervalFrames) {
            state.frameCounter = 0;
            if (state.queue.length > 0) {
                processNextNode();
                return;
            }
            state.lastPollResult = { frame: state.frame, empty: true };
            state.activeRoles = new Set(['dispatch']);
            state.narration = {
                role: 'dispatch',
                text: '第 ' + state.frame + ' 帧轮询：队列是空的，我先歇会儿。去左边点个 ＋1 吧。'
            };
            renderAll();
            return;
        }

        if (!state.running) {
            state.narration = {
                role: 'dispatch',
                text: '第 ' + state.frame + ' 帧还没到轮询点，再等 ' + framesUntilNextPoll() +
                    ' 帧。这次设置是每 ' + state.intervalFrames + ' 帧才检查一次队列。'
            };
            renderAll();
            return;
        }

        state.activeRoles = new Set();
        renderClock();
        renderRoles();
    }

    function resetAll() {
        stopTimer();
        state.running = false;
        state.frame = 0;
        state.frameCounter = 0;
        state.queue.length = 0;
        state.queued.clear();
        state.pending.clear();
        state.logs = [];
        state.triggerCount = 0;
        state.uiRefreshCount = 0;
        state.lastProcessed = null;
        state.lastPollResult = null;
        state.nodes.forEach(function (node) {
            node.pointNum = 0;
        });
        syncUIDisplayFromNodes();
        state.activeRoles = new Set(['dispatch']);
        state.narration = {
            role: 'dispatch',
            text: '小调已经就位。点左边的 ＋1 让派单员发一条消息，或者直接点「播放」。'
        };
        logRegistration();
        renderAll();
    }

    function togglePlay() {
        if (state.running) {
            state.running = false;
            stopTimer();
            state.activeRoles = new Set(['dispatch']);
            state.narration = {
                role: 'dispatch',
                text: '暂停一下。可以点「下一帧」逐帧看，也可以先触发几条业务事件再继续。'
            };
            renderAll();
            return;
        }

        state.running = true;
        state.activeRoles = new Set(['dispatch']);
        state.narration = {
            role: 'dispatch',
            text: '开演！从现在起每 ' + state.intervalFrames + ' 帧轮询一次，每次只处理队首一个节点。'
        };
        scheduleNextFrame();
        renderAll();
    }

    function stepFrame() {
        if (state.running) {
            state.running = false;
            stopTimer();
        }
        advanceFrame();
    }

    function setIntervalFrames(value) {
        const next = Math.max(1, Math.min(MAX_INTERVAL, Number(value) || 1));
        if (next === state.intervalFrames) {
            return;
        }
        state.intervalFrames = next;
        addLog('dispatch', '调整轮询间隔：每 ' + next + ' 帧检查一次队列');
        state.activeRoles = new Set(['dispatch']);
        state.narration = {
            role: 'dispatch',
            text: '好，改成每 ' + next + ' 帧轮询一次。已经数过的帧数继续保留；如果队列里有节点，下一次检查就按新间隔来。'
        };
        renderAll();
    }

    function setSpeed(value) {
        const ms = Number(value);
        if (!ms || ms === state.speedMs) {
            return;
        }
        state.speedMs = ms;
        if (state.running) {
            scheduleNextFrame();
        }
        renderControls();
    }

    function runScenario(key) {
        const scenario = SCENARIOS[key];
        if (!scenario) {
            return;
        }
        resetAll();
        if (state.intervalFrames !== scenario.interval) {
            state.intervalFrames = scenario.interval;
            addLog('dispatch', '轮询间隔设为每 ' + scenario.interval + ' 帧');
        }
        scenario.apply();
        state.running = true;
        state.activeRoles = new Set(['dispatch']);
        state.narration = { role: 'dispatch', text: scenario.narration };
        scheduleNextFrame();
        renderAll();
    }

    /* ---------- Rendering ---------- */

    function renderControls() {
        els.playIcon.textContent = state.running ? '⏸' : '▶';
        els.playLabel.textContent = state.running ? '暂停' : (state.frame > 0 && state.queue.length > 0 ? '继续' : '播放');
        els.playPauseBtn.setAttribute('aria-pressed', state.running ? 'true' : 'false');
        els.runStatus.classList.toggle('is-running', state.running);
        els.runStatusText.textContent = state.running
            ? '运行中 · 每 ' + state.intervalFrames + ' 帧轮询'
            : '已暂停';
        els.intervalRange.value = String(state.intervalFrames);
        els.intervalValue.textContent = '每 ' + state.intervalFrames + ' 帧';
        els.speedOptions.querySelectorAll('button[data-speed]').forEach(function (button) {
            const active = Number(button.dataset.speed) === state.speedMs;
            button.classList.toggle('is-active', active);
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    }

    function renderRoles() {
        const root = state.nodes.get(state.rootId);
        const metrics = {
            data: '已触发 ' + state.triggerCount + ' 次',
            dispatch: '队列 ' + state.queue.length + ' 个 · 每 ' + state.intervalFrames + ' 帧',
            tree: 'Main = ' + root.pointNum,
            ui: '已刷新 ' + state.uiRefreshCount + ' 次'
        };

        els.rolesStrip.innerHTML = Object.keys(ROLES).map(function (key) {
            const role = ROLES[key];
            const active = state.activeRoles.has(key);
            return '<article class="role-card' + (active ? ' is-active' : '') + '" data-role="' + key +
                '" style="--role-color:' + role.color + ';--role-soft:' + role.soft + '">' +
                '<div class="role-avatar" aria-hidden="true">' + role.icon + '</div>' +
                '<div class="role-info">' +
                    '<div class="role-layer">' + role.layer + '</div>' +
                    '<h3>' + role.name + '</h3>' +
                    '<p>' + role.duty + '</p>' +
                    '<span class="role-metric">' + metrics[key] + '</span>' +
                '</div>' +
            '</article>';
        }).join('');
    }

    function renderLeafRows() {
        els.leafRows.innerHTML = LEAF_ACTIONS.map(function (action) {
            const node = state.nodes.get(action.path);
            const hasPending = state.pending.has(action.path);
            const pending = hasPending ? state.pending.get(action.path) : 0;
            const logical = node.pointNum + pending;
            const minusDisabled = logical <= 0;
            const pendingChip = hasPending
                ? '<span class="pending-chip">待处理 ' + formatDelta(pending) + '</span>'
                : '';

            return '<div class="leaf-row" data-leaf="' + action.path + '">' +
                '<div class="leaf-meta">' +
                    '<span class="leaf-icon" aria-hidden="true">' + action.icon + '</span>' +
                    '<div class="leaf-text">' +
                        '<div class="leaf-title"><span>' + action.title + '</span>' + pendingChip + '</div>' +
                        '<code class="leaf-path">' + action.path + '</code>' +
                    '</div>' +
                '</div>' +
                '<div class="leaf-actions">' +
                    '<button class="mini-btn plus" type="button" data-action="plus" data-path="' + action.path +
                        '" aria-label="' + action.plusReason + '" title="' + action.plusReason + '">+1</button>' +
                    '<button class="mini-btn minus" type="button" data-action="minus" data-path="' + action.path +
                        '" aria-label="' + action.minusReason + '" title="' + action.minusReason + '"' +
                        (minusDisabled ? ' disabled' : '') + '>−1</button>' +
                '</div>' +
            '</div>';
        }).join('');
    }

    function renderQueue() {
        if (state.queue.length === 0) {
            els.queueList.innerHTML = '<div class="queue-empty">' +
                '<span class="empty-icon" aria-hidden="true">☕</span>' +
                '<div><strong>队列是空的</strong><p>去左边点一个 ＋1，让派单员发条消息。</p></div>' +
            '</div>';
            return;
        }

        els.queueList.innerHTML = state.queue.map(function (id, index) {
            const node = state.nodes.get(id);
            const isLeaf = node.children.length === 0;
            const pending = state.pending.has(id) ? state.pending.get(id) : 0;
            const kindText = isLeaf ? '叶节点 · 待应用 ' + formatDelta(pending) : '父节点 · 待汇总';
            const kindClass = isLeaf ? 'leaf' : 'parent';

            return '<div class="queue-item' + (index === 0 ? ' is-front' : '') + '" data-queue-id="' + id + '">' +
                '<span class="queue-order" aria-label="队列第 ' + (index + 1) + ' 位">' + (index + 1) + '</span>' +
                '<span class="depth-pill depth-' + node.depth + '">depth ' + node.depth + '</span>' +
                '<div class="queue-node">' +
                    '<div class="queue-name">' + node.name + '<span>' + node.cn + '</span></div>' +
                    '<code>' + node.id + '</code>' +
                '</div>' +
                '<span class="queue-kind ' + kindClass + '">' + kindText + '</span>' +
            '</div>';
        }).join('');
    }

    function collectTreeRows(id, prefix, isRoot, isLast, rows) {
        const node = state.nodes.get(id);
        const linePrefix = isRoot ? '' : prefix + (isLast ? '└─ ' : '├─ ');
        rows.push({ node: node, prefix: linePrefix });
        const childPrefix = isRoot ? '' : prefix + (isLast ? '   ' : '│  ');
        node.children.forEach(function (childId, index) {
            collectTreeRows(childId, childPrefix, false, index === node.children.length - 1, rows);
        });
    }

    function renderTree() {
        const rows = [];
        collectTreeRows(state.rootId, '', true, true, rows);
        const queuePositions = new Map();
        state.queue.forEach(function (id, index) {
            queuePositions.set(id, index);
        });

        els.treeList.innerHTML = rows.map(function (row) {
            const node = row.node;
            const isLeaf = node.children.length === 0;
            const queuedIndex = queuePositions.has(node.id) ? queuePositions.get(node.id) : -1;
            const isProcessed = state.lastProcessed && state.lastProcessed.id === node.id;
            const hasPending = state.pending.has(node.id);
            const chips = [];

            if (queuedIndex >= 0) {
                chips.push('<span class="tree-chip queued">排队 #' + (queuedIndex + 1) + '</span>');
            } else if (isProcessed) {
                chips.push('<span class="tree-chip processed">刚处理</span>');
            }
            if (isLeaf && hasPending) {
                chips.push('<span class="tree-chip pending">待处理 ' + formatDelta(state.pending.get(node.id)) + '</span>');
            }

            const rowClasses = 'tree-row depth-' + node.depth +
                (queuedIndex >= 0 ? ' is-queued' : '') +
                (isProcessed ? ' is-processed' : '');

            return '<div class="' + rowClasses + '" data-node-id="' + node.id + '">' +
                '<span class="tree-prefix" aria-hidden="true">' + row.prefix + '</span>' +
                '<div class="tree-card">' +
                    '<div class="tree-main">' +
                        '<div class="tree-title-line">' +
                            '<span class="tree-kind">' + (isLeaf ? '叶' : '父') + '</span>' +
                            '<span class="tree-name">' + node.name + '</span>' +
                            '<span class="tree-cn">' + node.cn + '</span>' +
                            '<span class="tree-depth">depth ' + node.depth + '</span>' +
                            chips.join('') +
                        '</div>' +
                        '<code class="tree-path">' + node.id + '</code>' +
                    '</div>' +
                '</div>' +
                '<span class="tree-value' + (node.pointNum > 0 ? ' has-value' : '') +
                    '" title="' + node.name + ' 当前红点值">' + node.pointNum + '</span>' +
            '</div>';
        }).join('');
    }

    function badgeHtml(key) {
        const value = state.uiDisplay.get(key) || 0;
        const visible = value > 0;
        const shown = value > 99 ? '99+' : String(value);
        return '<span class="badge' + (visible ? ' is-visible' : '') + '" data-badge="' + key +
            '" aria-label="红点数量 ' + value + '">' + shown + '</span>';
    }

    function appButtonHtml(key, icon, label, path) {
        const value = state.uiDisplay.get(key) || 0;
        return '<div class="app-button" data-ui="' + key + '" role="group" aria-label="' + label + '，红点 ' + value + '">' +
            '<div class="app-icon"><span aria-hidden="true">' + icon + '</span>' + badgeHtml(key) + '</div>' +
            '<span class="app-label">' + label + '</span>' +
            '<code>' + path + '</code>' +
        '</div>';
    }

    function mailTabHtml(key, icon, label, path) {
        const value = state.uiDisplay.get(key) || 0;
        return '<div class="mail-tab" data-ui="' + key + '" role="group" aria-label="' + label + '，红点 ' + value + '">' +
            '<span class="tab-icon" aria-hidden="true">' + icon + '</span>' +
            '<span class="tab-label">' + label + '</span>' +
            '<code>' + path + '</code>' +
            badgeHtml(key) +
        '</div>';
    }

    function renderUIScreens() {
        els.uiScreens.innerHTML =
            '<div class="screen main-screen">' +
                '<div class="screen-bar"><span>主界面</span><span class="screen-code">MainView</span></div>' +
                '<div class="app-grid">' +
                    appButtonHtml('mainMail', '✉️', '邮件', 'Main.Mail') +
                    appButtonHtml('mainTask', '🏁', '任务', 'Main.Task') +
                    appButtonHtml('mainAlliance', '🛡️', '联盟', 'Main.Alliacne') +
                '</div>' +
            '</div>' +
            '<div class="screen mail-screen">' +
                '<div class="screen-bar"><span>邮件界面</span><span class="screen-code">MailView</span></div>' +
                '<div class="mail-tabs">' +
                    mailTabHtml('mailSystem', '💬', '系统邮件', 'Main.Mail.System') +
                    mailTabHtml('mailTeam', '👥', '队伍邮件', 'Main.Mail.Team') +
                    mailTabHtml('mailAlliance', '🤝', '联盟邮件', 'Main.Mail.Alliance') +
                '</div>' +
            '</div>' +
            '<div class="ui-stats">' +
                '<span>已刷新角标 <strong>' + state.uiRefreshCount + '</strong> 次</span>' +
                '<span>启动时主动查询初始值</span>' +
            '</div>';
    }

    function renderClock() {
        const interval = state.intervalFrames;
        const remaining = framesUntilNextPoll();
        let dots = '';
        for (let i = 1; i <= interval; i++) {
            dots += '<i class="poll-dot' + (i <= remaining ? ' is-on' : '') + '"></i>';
        }

        let pollText = '本帧未轮询';
        let polling = false;
        if (state.lastPollResult && state.lastPollResult.frame === state.frame) {
            polling = true;
            pollText = state.lastPollResult.empty
                ? '本帧轮询：队列为空'
                : '本帧轮询：处理 ' + state.lastPollResult.name;
        } else if (state.frame === 0) {
            pollText = '等待第一帧';
        }

        els.clockRow.innerHTML =
            '<div class="frame-clock">' +
                '<span class="eyebrow">当前帧</span>' +
                '<span class="frame-number">' + state.frame + '</span>' +
                '<span class="frame-state">' + (state.running ? '运行中' : '已暂停') + '</span>' +
            '</div>' +
            '<div class="poll-meter">' +
                '<div class="poll-top">' +
                    '<span>轮询节奏：每 ' + interval + ' 帧一次</span>' +
                    '<span class="poll-now' + (polling ? ' is-polling' : '') + '">' + pollText + '</span>' +
                '</div>' +
                '<div class="poll-dots" role="img" aria-label="距离下一次轮询还有 ' + remaining + ' 帧">' + dots + '</div>' +
                '<div class="poll-foot">' +
                    '<span>距离下一次轮询：还有 ' + remaining + ' 帧</span>' +
                    '<span>下一次在第 ' + (state.frame + remaining) + ' 帧</span>' +
                '</div>' +
            '</div>';
    }

    function renderNarration() {
        const role = ROLES[state.narration.role] || ROLES.dispatch;
        els.narrationBox.innerHTML =
            '<div class="narration-avatar" aria-hidden="true" style="background:' + role.soft + '">' + role.icon + '</div>' +
            '<div class="narration-copy">' +
                '<span class="narration-speaker" style="color:' + role.color + '">' + role.layer + ' · ' + role.name + ' 说</span>' +
                '<p>' + escapeHtml(state.narration.text) + '</p>' +
            '</div>';
    }

    function renderLog() {
        els.eventLog.innerHTML = state.logs.map(function (entry) {
            return '<li class="log-item log-' + entry.role + '">' +
                '<span class="log-frame">帧 ' + entry.frame + '</span>' +
                '<span class="log-tag">' + LOG_TAGS[entry.role] + '</span>' +
                '<span class="log-text">' + escapeHtml(entry.text) + '</span>' +
            '</li>';
        }).join('');
        els.eventLog.scrollTop = els.eventLog.scrollHeight;
    }

    function renderAll() {
        renderControls();
        renderRoles();
        renderLeafRows();
        renderQueue();
        renderTree();
        renderUIScreens();
        renderClock();
        renderNarration();
        renderLog();
    }

    /* ---------- Small animations (fire-and-forget, respect reduced motion) ---------- */

    function animateQueueAdds(ids) {
        if (prefersReducedMotion()) {
            return;
        }
        ids.forEach(function (id) {
            const item = els.queueList.querySelector('.queue-item[data-queue-id="' + id + '"]');
            if (!item || typeof item.animate !== 'function') {
                return;
            }
            item.animate([
                { opacity: 0, transform: 'translateY(-8px) scale(.985)' },
                { opacity: 1, transform: 'translateY(0) scale(1)' }
            ], {
                duration: 320,
                easing: 'cubic-bezier(.2,.8,.2,1)'
            });
        });
    }

    function animateProcessing(nodeId, notifiedKeys) {
        if (prefersReducedMotion()) {
            return;
        }
        const row = els.treeList.querySelector('.tree-row[data-node-id="' + nodeId + '"]');
        if (row) {
            const card = row.querySelector('.tree-card');
            if (card && typeof card.animate === 'function') {
                card.animate([
                    { backgroundColor: '#fff1ec', boxShadow: '0 0 0 0 rgba(229,72,77,.30)' },
                    { backgroundColor: '#fffaf5', boxShadow: '0 0 0 10px rgba(229,72,77,0)' }
                ], {
                    duration: 700,
                    easing: 'ease-out'
                });
            }
        }

        notifiedKeys.forEach(function (key) {
            const item = els.uiScreens.querySelector('[data-ui="' + key + '"]');
            if (!item) {
                return;
            }
            item.classList.add('is-flashing');
            const badge = item.querySelector('.badge');
            if (badge && badge.classList.contains('is-visible') && typeof badge.animate === 'function') {
                badge.animate([
                    { transform: 'scale(1)' },
                    { transform: 'scale(1.35)' },
                    { transform: 'scale(1)' }
                ], {
                    duration: 460,
                    easing: 'ease-out'
                });
            }
            setTimeout(function () {
                item.classList.remove('is-flashing');
            }, 900);
        });
    }

    /* ---------- Wiring ---------- */

    function bindEvents() {
        els.playPauseBtn.addEventListener('click', togglePlay);
        els.stepBtn.addEventListener('click', stepFrame);
        els.resetBtn.addEventListener('click', resetAll);

        els.leafRows.addEventListener('click', function (event) {
            const button = event.target.closest('button[data-action]');
            if (!button || button.disabled) {
                return;
            }
            const path = button.dataset.path;
            const action = LEAF_ACTIONS.find(function (item) { return item.path === path; });
            if (!action) {
                return;
            }
            if (button.dataset.action === 'plus') {
                triggerLeaf(path, 1, action.plusReason);
            } else {
                triggerLeaf(path, -1, action.minusReason);
            }
        });

        els.scenarioButtons.addEventListener('click', function (event) {
            const button = event.target.closest('button[data-scenario]');
            if (button) {
                runScenario(button.dataset.scenario);
            }
        });

        els.intervalRange.addEventListener('change', function (event) {
            setIntervalFrames(event.target.value);
        });

        els.speedOptions.addEventListener('click', function (event) {
            const button = event.target.closest('button[data-speed]');
            if (button) {
                setSpeed(button.dataset.speed);
            }
        });
    }

    function init() {
        cacheElements();
        buildNodes();
        bindEvents();
        resetAll();

        // 首屏放一个暂停的示例：两封不同类型的邮件已经在队列里，等用户按下播放或下一帧。
        triggerLeaf('Main.Mail.System', 1, '收到一封系统邮件');
        triggerLeaf('Main.Mail.Team', 1, '收到一封队伍邮件');
        state.running = false;
        stopTimer();
        state.activeRoles = new Set(['dispatch']);
        state.narration = {
            role: 'dispatch',
            text: '清单已经排好：System → Team → Mail → Main。点「播放」或「下一帧」，看小调怎么逐个处理。'
        };
        renderAll();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
