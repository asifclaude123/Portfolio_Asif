// Insights pages: only the mobile menu needs JS.
(function(){
  const b=document.getElementById('menuBtn'),l=document.getElementById('links');
  if(!b||!l)return;
  b.addEventListener('click',()=>{const o=l.classList.toggle('open');b.setAttribute('aria-expanded',o)});
})();
