// Runs in one network-isolated fixture view. This is a deterministic sample
// for testing the routing and review process. It does not run a model.
(() => {
  const route=document.body.dataset.profile;
  if (localStorage.getItem("trial") || !["A","B"].includes(route) ||
      window.shiyuDesktop || window.shiyuPanel || window.shiyuDual || window.require) return;
  localStorage.setItem("trial",route);
  window.writeSample = async (expected) => {
    const current=await fetch("/v1/draft-task",{cache:"no-store"});
    if (current.status!==200) return;
    const {taskId,lines:texts,expiresAt}=await current.json();
    if (taskId!==expected || Date.now()>=expiresAt) return;
    const last=texts.at(-1);
    let text;
    if (route==="A") {
      if (last.includes("小鸟")) text="这张好有画面感！小鸟刚好飞进镜头里，时机真巧。";
      else if (last.includes("河边")) text="晚霞映在水里一定很漂亮。你拍的是倒影，还是把天空也拍进去了？";
      else text="喜欢呀，尤其是日落前后的光。你拍的粉色晚霞持续了多久？";
    } else {
      if (last.includes("地图")) text="手绘地图很有意思，翻到哪一页让你最想出发？";
      else if (last.includes("随笔")) text="一整面墙的旅行随笔，感觉能逛很久。你先翻了哪一本？";
      else text="喜欢，旧书店里总有些意外收获。你这次淘到喜欢的书了吗？";
    }
    const result=await fetch("/v1/draft",{
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({taskId,text})
    });
    if (result.status===201) return localStorage.getItem("trial");
  };
})();
