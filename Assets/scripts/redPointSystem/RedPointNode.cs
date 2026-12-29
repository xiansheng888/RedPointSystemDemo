using System.Collections.Generic;
using UnityEngine;

public class RedPointNode
{
    public string nodeName;//节点名称
    public int depth = 0;//节点在红点树中的深度，根节点为0
    public int pointNum = 0;//红点数量
    public RedPointNode parent = null;//父节点
    public event RedPointSystem.OnPointNumChange numChangeFunc;//发生变化的回调
    //子节点
    public Dictionary<string, RedPointNode> dicChilds = new Dictionary<string, RedPointNode>();

    //设置叶子节点红点数量（由红点系统在节点出队时调用）
    public void SetRedPointNum(int rpNum)
    {
        if (dicChilds.Count > 0)//红点树数量只能设置叶子节点
        {
            Debug.LogError("只能设置叶子节点");
            return;
        }
        pointNum += rpNum;

        NotifyPointNumChange();
    }

    //根据子节点重新计算当前节点红点数量（由红点系统在父节点出队时调用）
    public void ChangePredPointNum()
    {
        int num = 0;
        foreach (var node in dicChilds.Values)
        {
            num += node.pointNum;
        }
        if (num != pointNum)//红点有变化
        {
            pointNum = num;
            NotifyPointNumChange();
        }
    }

    //通知红点数量变化
    public void NotifyPointNumChange()
    {
        numChangeFunc?.Invoke(this);
    }
}
