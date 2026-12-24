export async function readNativeChat(device, page) {
  const raw=await device.adb(["exec-out","uiautomator","dump","/dev/tty"]);
  return page.evaluate(raw=>{
    const xml=raw.slice(raw.indexOf("<?xml"),raw.indexOf("</hierarchy>")+12);
    const doc=new DOMParser().parseFromString(xml,"text/xml");
    const node=id=>doc.querySelector('[resource-id="local.muse.draftlab:id/'+id+'"]');
    return {name:node("recipient")?.getAttribute("text"),draft:node("draft")?.getAttribute("text"),
      send:node("send")?.getAttribute("enabled"),
      incoming:[...doc.querySelectorAll('[resource-id="local.muse.draftlab:id/incoming"]')].map(n=>n.getAttribute("text"))};
  },raw);
}
