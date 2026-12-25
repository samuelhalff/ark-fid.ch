/**
 * Runs with the layout nonce before Next starts. Catch only pending button
 * clicks (including Enter and Space) before React can hydrate or replay them.
 * The button is type="button" and the form uses method="dialog" outside a
 * dialog, so even without scripts there is no native submission path.
 */
export const CONTACT_PENDING_SCRIPT = `document.addEventListener("click",function(e){
  var b=e.target.closest&&e.target.closest("button[data-contact-pending]");
  if(!b)return;
  e.preventDefault();
  e.stopPropagation();
  var notice=document.getElementById("contact-loading");
  if(notice)notice.hidden=false;
  b.dispatchEvent(new Event("contact-retry",{bubbles:true}));
},true);`;
