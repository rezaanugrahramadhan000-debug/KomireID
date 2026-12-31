// Ganti emoji di teks dengan gambar gaya Apple (emoji-datasource-apple).
(()=>{
const CDN='https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/';
const ada=/\p{Emoji_Presentation}|\uFE0F|\u20E3/u;
const emoji=/\p{Emoji_Presentation}|\p{Regional_Indicator}|\uFE0F|\u20E3/u;
const lewati='script,style,textarea,input,select,option,title,svg,[contenteditable],.emoLapis';
const pecah=new Intl.Segmenter();
const kode=s=>[...s].map(c=>c.codePointAt(0).toString(16).padStart(4,'0')).join('-');
function gambar(s){
  const i=new Image();i.className='emo';i.alt=s;i.draggable=false;
  let coba=0;
  // Nama file kadang butuh/tidak butuh fe0f; kalau tetap gagal, pakai emoji bawaan.
  i.onerror=()=>{if(!coba++&&!s.includes('\uFE0F'))i.src=CDN+kode(s)+'-fe0f.png';else i.replaceWith(s)};
  i.src=CDN+kode(s)+'.png';return i;
}
function ganti(t){
  if(!emoji.test(t.data)||!t.parentElement||t.parentElement.closest(lewati))return;
  const f=document.createDocumentFragment();let teks='',kena=false;
  for(const{segment:s}of pecah.segment(t.data)){
    if(ada.test(s)){f.append(teks,gambar(s));teks='';kena=true}else teks+=s;
  }
  if(kena){f.append(teks);t.replaceWith(f)}
}
function jelajah(n){
  if(n.nodeType===3)return ganti(n);
  if(n.nodeType!==1)return;
  const w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),l=[];
  while(w.nextNode())l.push(w.currentNode);
  l.forEach(ganti);
}
// Kotak ketik chat tidak bisa berisi gambar, jadi ditimpa lapisan dengan lebar huruf yang sama persis.
function pasang(el){
  if(el.dataset.emo)return;el.dataset.emo=1;
  const lapis=document.createElement('div');lapis.className='emoLapis';lapis.setAttribute('aria-hidden','true');
  const isi=document.createElement('span');lapis.append(isi);el.after(lapis);
  if(getComputedStyle(el.parentElement).position==='static')el.parentElement.style.position='relative';
  const warna=getComputedStyle(el).color;
  const geser=()=>{isi.style.transform=`translateX(${-el.scrollLeft}px)`};
  function gambarUlang(){
    const v=el.value,aktif=ada.test(v);
    lapis.style.display=aktif?'flex':'none';
    el.style.webkitTextFillColor=aktif?'transparent':'';
    if(!aktif)return;
    const g=getComputedStyle(el);
    Object.assign(lapis.style,{position:'absolute',pointerEvents:'none',overflow:'hidden',alignItems:'center',whiteSpace:'pre',color:warna,
      left:el.offsetLeft+el.clientLeft+'px',top:el.offsetTop+el.clientTop+'px',width:el.clientWidth+'px',height:el.clientHeight+'px',
      paddingLeft:g.paddingLeft,paddingRight:g.paddingRight,boxSizing:'border-box',font:g.font,letterSpacing:g.letterSpacing});
    lapis.style.clipPath=`inset(0 ${g.paddingRight} 0 ${g.paddingLeft})`;
    isi.textContent='';
    for(const{segment:c}of pecah.segment(v)){
      if(!ada.test(c)){isi.append(c);continue}
      const kotak=document.createElement('span'),asli=document.createElement('span'),i=gambar(c);
      asli.textContent=c;kotak.append(asli);isi.append(kotak);
      i.onload=()=>{asli.style.visibility='hidden';kotak.style.background=`url("${i.src}") center/contain no-repeat`};
    }
    geser();requestAnimationFrame(geser);
  }
  // Tombol emoji dan tombol kirim mengubah value lewat kode, tanpa event "input".
  const d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
  Object.defineProperty(el,'value',{configurable:true,get(){return d.get.call(this)},set(x){d.set.call(this,x);gambarUlang()}});
  for(const e of['input','focus'])el.addEventListener(e,gambarUlang);
  for(const e of['scroll','keyup','click','touchend','selectionchange'])el.addEventListener(e,()=>requestAnimationFrame(geser));
  new ResizeObserver(gambarUlang).observe(el);
}
const cari=()=>{const el=document.getElementById('teksC');if(el)pasang(el)};
new MutationObserver(cari).observe(document.body,{childList:true,subtree:true});
cari();
jelajah(document.body);
new MutationObserver(m=>m.forEach(x=>x.type==='characterData'?ganti(x.target):x.addedNodes.forEach(jelajah)))
  .observe(document.body,{childList:true,subtree:true,characterData:true});
})();
