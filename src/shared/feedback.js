export function toast(msg){
  const t=document.getElementById('toast');t.innerText=msg;t.classList.add('show');
  clearTimeout(window.__tt);window.__tt=setTimeout(()=>t.classList.remove('show'),1500)
}
