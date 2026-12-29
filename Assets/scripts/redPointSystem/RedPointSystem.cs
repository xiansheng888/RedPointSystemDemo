using System.Collections.Generic;
using System.Threading.Tasks;
using UnityEngine;

public class RedPointSystem
{
    public delegate void OnPointNumChange(RedPointNode node);//红点变化通知
    RedPointNode mRootNode;//红点树Root节点

    private List<RedPointNode> mUpdateQueue = new List<RedPointNode>();//待更新节点队列，按depth由大到小排序
    private HashSet<RedPointNode> mQueuedNodes = new HashSet<RedPointNode>();//已入队节点，用于去重
    private Dictionary<RedPointNode, int> mPendingLeafDelta = new Dictionary<RedPointNode, int>();//叶子节点尚未应用的增量

    private int mUpdateIntervalFrames = 1;//轮询间隔帧数
    private int mUpdateFrameCounter = 0;//距离上一次轮询已经过去的帧数
    private int mUpdateLoopId = 0;//轮询循环标识，重新初始化时让旧循环退出

    static List<string> lstRedPointTreeList = new List<string>//初始化红点树
    {
        RedPointConst.main,
        RedPointConst.mail,
        RedPointConst.mailSystem,
        RedPointConst.mailTeam,
        RedPointConst.mailAlliance,
        RedPointConst.task,
        RedPointConst.alliance,

    };

    #region 单例模式
    private static RedPointSystem _instance;
    public static RedPointSystem Instance
    {
        get
        {
            if (_instance == null)
            {
                _instance = new RedPointSystem();
            }
            return _instance;
        }
    }
    private RedPointSystem() { }
    #endregion

    /// <summary>
    /// 轮询间隔帧数（每N帧处理一个节点），默认为1帧，最小为1
    /// </summary>
    public int UpdateIntervalFrames
    {
        get { return mUpdateIntervalFrames; }
        set { mUpdateIntervalFrames = value < 1 ? 1 : value; }
    }

    public void InitRedPointTreeNode()
    {
        mUpdateLoopId++;
        mUpdateFrameCounter = 0;
        mUpdateQueue.Clear();
        mQueuedNodes.Clear();
        mPendingLeafDelta.Clear();

        mRootNode = new RedPointNode();
        mRootNode.nodeName = RedPointConst.main;
        mRootNode.depth = 0;

        foreach (var s in lstRedPointTreeList)
        {
            var node = mRootNode;
            var treeNodeAy = s.Split('.');
            if (treeNodeAy[0] != mRootNode.nodeName)
            {
                Debug.Log("红点树根节点错误:" + treeNodeAy[0]);
                continue;
            }
            if (treeNodeAy.Length > 1)
            {
                for (int i = 1; i < treeNodeAy.Length; i++)
                {
                    if (!node.dicChilds.ContainsKey(treeNodeAy[i]))
                    {
                        node.dicChilds.Add(treeNodeAy[i], new RedPointNode());
                    }
                    node.dicChilds[treeNodeAy[i]].nodeName = treeNodeAy[i];
                    node.dicChilds[treeNodeAy[i]].parent = node;
                    node.dicChilds[treeNodeAy[i]].depth = node.depth + 1;

                    node = node.dicChilds[treeNodeAy[i]];
                }
            }
        }
        startCheckUpdate(mUpdateLoopId).Coroutine();
    }

    private async Task startCheckUpdate(int loopId)
    {
        while (true)
        {
            await new WaitForUpdate();
            if (loopId != mUpdateLoopId)//重新初始化后，旧循环退出
            {
                return;
            }
            CheckUpdateFrame();
        }
    }

    //每帧调用一次，每过N帧轮询一次队列，每次只处理一个节点
    private void CheckUpdateFrame()
    {
        mUpdateFrameCounter++;
        if (mUpdateFrameCounter < mUpdateIntervalFrames)
        {
            return;
        }
        mUpdateFrameCounter = 0;

        if (mUpdateQueue.Count > 0)
        {
            UpdateOneNode();
        }
    }

    //给这棵树绑定一个事件回调
    public void SetRedPointNodeCallBack(string strNode, RedPointSystem.OnPointNumChange callBack)
    {
        var nodeList = strNode.Split('.');//分析树节点
        if (nodeList.Length == 1)
        {
            if (nodeList[0] != RedPointConst.main)
            {
                Debug.Log("获取错误的根节点！当前是" + nodeList[0]);
                return;
            }
        }

        var node = mRootNode;
        for (int i = 1; i < nodeList.Length; i++)
        {
            if (!node.dicChilds.ContainsKey(nodeList[i]))
            {
                Debug.Log("不包含子节点：" + nodeList[i]);
                return;
            }
            node = node.dicChilds[nodeList[i]];

            if (i == nodeList.Length - 1)//最后一个节点了
            {
                node.numChangeFunc += callBack;
                return;
            }
        }

    }

    public void SetInvoke(string strNode, int rpNum)
    {
        if (mRootNode == null)
        {
            Debug.LogError("红点树尚未初始化");
            return;
        }

        RedPointNode node = GetNodeByName(strNode);
        if (node == null)
        {
            Debug.LogError("找不到红点节点:" + strNode);
            return;
        }
        if (node.dicChilds.Count > 0)
        {
            Debug.LogError("只能设置叶子节点:" + strNode);
            return;
        }

        //同一叶子节点在出队前多次触发时，只累计增量，不重复入队
        if (mPendingLeafDelta.ContainsKey(node))
        {
            mPendingLeafDelta[node] += rpNum;
        }
        else
        {
            mPendingLeafDelta.Add(node, rpNum);
        }

        //叶节点及所有祖先节点入队，队列内部会去重并按depth降序插入
        for (RedPointNode tmpNode = node; tmpNode != null; tmpNode = tmpNode.parent)
        {
            if (!mQueuedNodes.Add(tmpNode))
            {
                //当前节点已在队列中，说明它的祖先节点也一定在队列中
                break;
            }
            InsertUpdateQueue(tmpNode);
        }
    }

    //将节点按depth由大到小插入队列，相同深度保持入队顺序
    private void InsertUpdateQueue(RedPointNode node)
    {
        int index = 0;
        while (index < mUpdateQueue.Count && mUpdateQueue[index].depth >= node.depth)
        {
            index++;
        }
        mUpdateQueue.Insert(index, node);
    }

    //处理并出队一个节点，每次轮询只调用一次
    private void UpdateOneNode()
    {
        if (mUpdateQueue.Count == 0)
        {
            return;
        }

        RedPointNode node = mUpdateQueue[0];
        mUpdateQueue.RemoveAt(0);
        mQueuedNodes.Remove(node);//先移出队列，回调中再次触发该节点时可以重新入队

        if (node.dicChilds.Count > 0)
        {
            //父节点在子节点之后处理，此时子节点的数量已经是最新的
            node.ChangePredPointNum();
            return;
        }

        int delta;
        if (mPendingLeafDelta.TryGetValue(node, out delta))
        {
            mPendingLeafDelta.Remove(node);
            node.SetRedPointNum(delta);
        }
    }


    private RedPointNode GetNodeByName(string strNode)
    {
        if (string.IsNullOrEmpty(strNode))
        {
            Debug.LogError("红点节点路径为空");
            return null;
        }
        var nodeList = strNode.Split('.');//分析树节点
        if (nodeList.Length == 1)
        {
            if (nodeList[0] != RedPointConst.main)
            {
                Debug.Log("获取错误的根节点！当前是" + nodeList[0]);
                return null;
            }
        }
        var node = mRootNode;
        for (int i = 1; i < nodeList.Length; i++)
        {
            if (!node.dicChilds.ContainsKey(nodeList[i]))
            {
                Debug.Log("不包含子节点：" + nodeList[i]);
                return null;
            }
            node = node.dicChilds[nodeList[i]];
            if (i == nodeList.Length - 1)//最后一个节点了
            {
                return node;
            }
        }
        return null;
    }
    public bool GetNodeRedPoint(string strNode, out RedPointNode redPointNode)
    {
        var nodeList = strNode.Split('.');//分析树节点
        if (nodeList.Length == 1)
        {
            if (nodeList[0] != RedPointConst.main)
            {
                Debug.Log("获取错误的根节点！当前是" + nodeList[0]);
                redPointNode = null;
                return false;
            }
        }
        var node = mRootNode;
        for (int i = 1; i < nodeList.Length; i++)
        {
            if (!node.dicChilds.ContainsKey(nodeList[i]))
            {
                Debug.Log("不包含子节点：" + nodeList[i]);
                redPointNode = null;
                return false;
            }
            node = node.dicChilds[nodeList[i]];
            if (i == nodeList.Length - 1)//最后一个节点了
            {
                redPointNode = node;
                return node.pointNum > 0;//设置节点的红点数量
            }
        }
        redPointNode = null;
        return false;
    }
}
