using System.Collections;
using System.Collections.Generic;
using UnityEngine;
 
public class NewBehaviourScript : MonoBehaviour
{
    // Start is called before the first frame update
    public GameObject cube;
 
    public AnimationCurve m_scale_curve;
    IEnumerator Start()
    {
        for (int i = 0; i < 10000; i++)
        {
            for (int j = 0; j < 10; j++)
            {
                var op = Object.InstantiateAsync<GameObject>(cube, new Vector3(i, 0, j), Quaternion.identity);
                yield return op;
                op.Result[0].name = $"Cube_{i}_{j}";
            }
        }


        //for (int i = 0; i < 10000; i++)
        //{
        //    for (int j = 0; j < 10; j++)
        //    {
        //        var op = Object.Instantiate<GameObject>(cube, new Vector3(i, 0, j), Quaternion.identity);
        //        //yield return op;
        //        op.name = $"Cube_{i}_{j}";
        //    }
        //}

        yield return null;
    }

    // Update is called once per frame
    void Update()
    {

    }
}
