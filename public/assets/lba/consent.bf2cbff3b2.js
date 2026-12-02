// Google Analytics with Consent Mode v2, same rules as ark-fid.ch (src/lib/consent-mode.ts).
// Loaded first in <head>, before any gtag 'js'/'config' or event. The build fills in the
// measurement id and the EEA + UK region list from src/lib/consent-mode.ts.
(function(){
  // Internal device (?interne=1 marks it, ?interne=0 clears; same rule as src/lib/consent-mode.ts):
  // no gtag at all (callers check typeof window.gtag).
  var iq=null,on=false;try{iq=new URLSearchParams(location.search).get('interne');on=iq==='1';var ls=window.localStorage;if(iq==='1')ls.setItem('mesure-interne','1');else if(iq==='0')ls.removeItem('mesure-interne');else on=ls.getItem('mesure-interne')==='1';}catch(e){}
  if(on)return;
  var ID='G-BXZ54E31FL',EEA_UK=["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IS","IE","IT","LV","LI","LT","LU","MT","NL","NO","PL","PT","RO","SK","SI","ES","SE","GB"],KEY='cookieConsent';
  window.dataLayer=window.dataLayer||[];
  function gtag(){window.dataLayer.push(arguments)}
  window.gtag=gtag;
  function state(v){return {ad_storage:v,analytics_storage:v,ad_user_data:v,ad_personalization:v}}
  var denied=state('denied'),granted=state('granted');
  // Since 23.11.2026 (Sam): ignoring the banner = accepting, everywhere. Single default; the EEA_UK
  // list stays available to restore a regional opt-in rule (see CONSENT_DEFAULT_RULES).
  void EEA_UK;
  gtag('consent','default',granted);
  gtag('set','ads_data_redaction',true);
  // A saved choice overrides the regional default. Same rule as the main site (pickStoredConsent):
  // the cookie shared by all ark-fid.ch hosts (ark_consent) wins, then this host's cookie; the
  // localStorage mirror only counts where cookies cannot be stored.
  function ok(v){return v==='accepted'||v==='minimal'||v==='declined'}
  var c=null,k=null,l=null,ce=true;
  try{var n=document.cookie.match(/(?:^|; )ark_consent=([^;]*)/);if(n)k=n[1];var m=document.cookie.match(/(?:^|; )cookieConsent=([^;]*)/);if(m)c=m[1]}catch(e){}
  try{l=localStorage.getItem(KEY)}catch(e){}
  try{ce=navigator.cookieEnabled!==false}catch(e){}
  if(ok(k))c=k;else if(!ok(c))c=(!ce&&ok(l))?l:null;
  if(c==='accepted')gtag('consent','update',granted);
  else if(c==='minimal'||c==='declined')gtag('consent','update',denied);
  gtag('js',new Date());
  // cookie_domain auto: the _ga cookie is set on ark-fid.ch, shared with the main site.
  gtag('config',ID,{cookie_domain:'auto'});
  var s=document.createElement('script');s.async=true;
  s.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(ID);
  (document.head||document.documentElement).appendChild(s);
})();
