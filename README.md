# 🔴 RedPointSystemDemo

> **面向 Unity 游戏客户端的树形红点通知系统：业务只提交变化，框架统一调度，UI 按需刷新。**

![Unity](https://img.shields.io/badge/Unity-2022.3%20LTS-222222?logo=unity)
![C%23](https://img.shields.io/badge/C%23-async%2Fawait-512BD4)
![UI](https://img.shields.io/badge/UI-uGUI-2196F3)
![License](https://img.shields.io/badge/License-MITNC--1.0-orange)

[在线交互演示](https://xiansheng888.github.io/RedPointSystemDemo/redpoint-playground/) · [快速体验](#快速体验) · [核心亮点](#核心亮点) · [架构设计](#架构设计) · [快速接入](#快速接入) · [使用指南](红点系统使用指南.md)

## 项目介绍

在 SLG、MMORPG 等游戏中，邮件、任务、联盟、活动、背包等模块往往存在大量、多层级的红点提示。如果各业务模块直接操作 UI，容易造成业务与界面耦合、父级数量重复计算，以及短时间内大量红点变化引发的频繁刷新。

**RedPointSystemDemo** 提供了一套集中式的红点管理与调度方案。它通过树形结构管理通知关系，使用事件回调连接业务与表现层，并将红点变化纳入可控制频率的更新队列。

项目包含 Unity 邮件系统示例，以及一个可以脱离 Unity 运行的浏览器交互演示。既适合学习游戏客户端框架设计，也可作为实际项目中构建通用红点模块的参考实现。

## 核心亮点

| 特点 | 实现方式与优势 |
| --- | --- |
| 🌲 **树形层级管理** | 使用点分隔的路径组织节点，如 `Main.Mail.System`。业务只更新叶节点，父节点自动汇总直接子节点数量。 |
| 🔗 **业务与 UI 解耦** | 业务侧调用统一接口报告数量变化，UI 按需查询或监听节点事件，不需要业务代码逐层刷新各个界面。 |
| 🔁 **增量合并** | 使用 `Dictionary` 累计同一叶节点尚未处理的增量，将多次触发合并为一次叶节点处理。 |
| 🧹 **队列去重** | 使用 `HashSet` 标记待处理节点，共享祖先节点在出队前不会重复入队，减少重复汇总。 |
| 📐 **深节点优先调度** | 待更新节点按深度从大到小排列，优先处理子节点，再汇总父节点；同深度保持入队顺序。 |
| ⏱️ **可配置的分帧更新** | 每 N 帧处理一个节点，默认每帧处理一个，通过 `UpdateIntervalFrames` 调节处理节奏。 |
| 🎯 **按变化通知** | 父节点仅在汇总数量变化时触发回调；支持在 UI 初始化时查询状态。 |
| 🎭 **可视化调度演示** | 无需 Unity，逐帧查看数据上报、节点排队、增量合并、父级汇总和 UI 通知。 |

这些机制的目标是削减高频变化带来的重复计算和刷新，并分散单帧工作量。具体性能收益应结合实际节点规模、事件频率和目标设备，通过 Profiler 验证。

## 架构设计

```mermaid
flowchart LR
    A[业务层 / Model] -->|SetInvoke: 叶节点增量| B[RedPointSystem]
    B --> C[增量合并与队列去重]
    C --> D[按深度排序的分帧调度]
    D --> E[叶节点计数更新]
    D --> F[父节点数量汇总]
    E --> G[节点事件回调]
    F --> G
    G --> H[UI 表现层 / View]
    H -.->|主动查询| B
```

以邮件红点为例：

```text
Main
├── Mail
│   ├── System    系统邮件
│   ├── Team      队伍邮件
│   └── Alliance  联盟邮件
├── Task          任务
└── 联盟          （路径常量为 Main.Alliacne）
```

假设系统邮件有 2 封未读、队伍邮件有 1 封未读，则邮件入口的红点数量为 **3**。阅读一封系统邮件后，业务提交 `-1`，调度器先处理系统邮件节点，再处理邮件及更上层节点，邮件入口最终变为 **2**。

同一节点在出队前连续收到 `+1`、`+1`、`-1` 时，只需处理净增量 `+1`。多个叶节点同时变化且共享父节点时，可以复用同一次待处理的父节点汇总。

## 适用范围

- **SLG / MMORPG**：邮件、联盟、任务、活动、可领取奖励等多层级通知。
- **RPG / 卡牌 / 养成类游戏**：背包新物品、角色培养、装备强化、图鉴、成就、招募等提醒。
- **中大型 Unity 客户端**：业务模块较多、红点分布在多个 UI 层级，希望统一管理与控制刷新频率的项目。
- **框架学习与团队技术分享**：理解观察者模式、树形数据结构、事件驱动、队列去重和分帧调度。

邮件分类与主界面红点是仓库中的实际演示场景；其他业务是可扩展的应用方向，并非已实现的完整游戏功能。

## 快速体验

### 方式一：浏览器交互演示（无需 Unity）

⭐ **[立即在线体验红点调度小剧场](https://xiansheng888.github.io/RedPointSystemDemo/redpoint-playground/)**（GitHub Pages）

无需下载仓库或安装 Unity，直接在浏览器中体验。亦可查看 [演示源码](docs/redpoint-playground/)。

在线页面可以暂停、单步推进帧、调节轮询间隔，并观察以下四个内置场景：

1. 同一叶节点连续增加：增量合并。
2. 两类邮件同时到达：共享父节点去重。
3. 增加后立即减少：净增量为零时的处理。
4. 调慢轮询：分帧更新与显示延迟的关系。

> 也支持离线体验：将仓库下载或克隆到本地，用浏览器打开 `docs/redpoint-playground/index.html`，保留同目录的 CSS 和 JS 文件。

### 方式二：Unity Demo

1. 克隆仓库：

   ```bash
   git clone https://github.com/xiansheng888/RedPointSystemDemo.git
   ```

2. 通过 Unity Hub 添加项目，推荐使用仓库当前记录的编辑器版本 **2022.3.62f1c1**，以 [ProjectVersion.txt](ProjectSettings/ProjectVersion.txt) 为准。
3. 打开 [SampleScene.unity](Assets/Scenes/SampleScene.unity)，进入 Play Mode。
4. 点击示例中的「插入邮件数据」，观察主界面邮件入口及邮件分类的红点变化；打开邮件列表并点击未读邮件，观察计数减少。

## 快速接入

核心入口是 `RedPointSystem.Instance`。项目启动时统一初始化一次；接入现有项目时，可根据业务定义调整 `RedPointConst` 及红点树路径列表。

```csharp
// 系统启动时（BootStart 已负责初始化 Demo）
RedPointSystem.Instance.InitRedPointTreeNode();

// 默认每帧处理一个节点，也可以根据项目需求调整
RedPointSystem.Instance.UpdateIntervalFrames = 1;

// Model：收到一封未读系统邮件
RedPointSystem.Instance.SetInvoke(RedPointConst.mailSystem, +1);

// Model：一封邮件首次从未读变为已读
RedPointSystem.Instance.SetInvoke(RedPointConst.mailSystem, -1);
```

UI 可以监听感兴趣的节点：

```csharp
RedPointSystem.Instance.SetRedPointNodeCallBack(
    RedPointConst.mail,
    node => Debug.Log($"邮件红点数量：{node.pointNum}")
);
```

也可以使用 `GetNodeRedPoint(path, out node)` 查询当前已经处理的节点状态。

**接入注意：** `SetInvoke(path, delta)` 是增量提交接口，不是绝对值赋值；`0` 不代表清零。通知会随队列处理逐步传播，因此不应在提交后立即断言父节点已更新。业务侧应保证状态变化与增量一致，UI 订阅需结合界面生命周期避免重复注册；轮询间隔增大可降低处理频率，但可见延迟也可能增加。

## 技术栈

- **Unity 2022.3 LTS / C#**：运行环境与核心逻辑实现。
- **uGUI / UnityEngine.UI**：邮件入口、分类与列表的红点表现。
- **C# 集合与事件委托**：`List`、`Dictionary`、`HashSet`，实现节点管理、增量缓存和队列去重。
- **async/await + AsyncAwaitUtil**：使用 Unity 帧等待驱动调度循环，并非将 UI 更新放到后台线程。
- **设计模式**：单例、观察者、树形组合结构以及 Model / View 职责分离。
- **HTML / CSS / JavaScript**：无需 Unity 的红点调度交互演示。
- **OpenSpec**：仓库提供基于规范的 AI 辅助开发工作流配置。

## 项目结构

```text
RedPointSystemDemo/
├── Assets/
│   ├── scripts/
│   │   ├── redPointSystem/
│   │   │   ├── RedPointSystem.cs   # 红点树管理、增量缓存与调度
│   │   │   ├── RedPointNode.cs     # 节点计数、汇总与回调
│   │   │   └── RedPointConst.cs    # 节点路径定义
│   │   ├── UI/                    # 主界面及邮件示例
│   │   └── BootStart.cs           # 初始化入口
│   ├── Scenes/SampleScene.unity  # Unity 演示场景
│   └── 3rd/AsyncAwaitUtil/        # 帧等待支持
├── docs/redpoint-playground/      # 浏览器可视化演示
├── openspec/                      # 规范驱动开发配置
├── 红点系统使用指南.md
└── LICENSE
```

- [红点系统核心源码](Assets/scripts/redPointSystem/)
- [完整使用指南](红点系统使用指南.md)（其中旧版计数示例以当前源码和本 README 的增量约定为准）
- [项目许可](LICENSE)

## 参与交流

如果你正在开发 Unity 游戏客户端，或者对红点架构、UI 优化、事件驱动等话题感兴趣，欢迎体验、提出 Issue、交流实现思路。

如果本项目对你有帮助，欢迎点亮 ⭐ **Star**，让更多 Unity 开发者发现它。

## License

本项目采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)。使用、修改及分发请遵循仓库中的完整许可条款。
