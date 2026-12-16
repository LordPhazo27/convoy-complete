import{getStore}from"@netlify/blobs";import crypto from"node:crypto";
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{"content-type":"application/json","cache-control":"no-store"}});
const rc=()=>crypto.randomBytes(3).toString("hex").toUpperCase(),hp=(p,s)=>crypto.scryptSync(p,s,32).toString("hex");
const CAP={free:4,plus:12,pro:99},VEH=["sedan","suv","truck","sport"],COL=["#e11d48","#2563eb","#16a34a","#f59e0b","#7c3aed","#0891b2","#ea580c","#475569"];
const eq=(a,b)=>a.length===b.length&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
export default async req=>{
if(req.method!=="POST")return J({err:"POST only"},405);
let b;try{b=await req.json()}catch{return J({err:"Bad request"},400)}
const S=getStore({name:"convoy",consistency:"strong"});
let sec=await S.get("secret");if(!sec){sec=crypto.randomBytes(32).toString("hex");await S.set("secret",sec)}
let DB=await S.get("db",{type:"json"});if(!DB)DB={users:{},circle:"My Convoy",code:rc(),banner:null};
const save=()=>S.setJSON("db",DB),sig=id=>id+"."+crypto.createHmac("sha256",sec).update(id).digest("hex"),now=Date.now();
let dirty=false;for(const u of Object.values(DB.users))if(u.end&&u.end<now){u.plan="free";u.end=null;dirty=true}
if(dirty)await save();
if(b.a==="ping")return J({ok:1});
if(b.a==="join"){const em=String(b.email||"").trim().toLowerCase(),pw=String(b.pass||"");
if(!/\S+@\S+\.\S+/.test(em)||pw.length<6)return J({err:"Enter a valid email and a passcode of 6+ characters"});
let u=Object.values(DB.users).find(x=>x.email===em);
if(u){if(!eq(hp(pw,u.salt),u.ph))return J({err:"Wrong email or passcode"},401);if(u.status!=="active")return J({err:"This account is suspended"},403)}
else{const n=Object.keys(DB.users).length,first=!n;if(!first&&String(b.code||"").trim().toUpperCase()!==DB.code)return J({err:"Wrong invite code"},403);
const nm=String(b.name||"").trim().slice(0,40);if(!nm)return J({err:"Enter your name"});const salt=crypto.randomBytes(16).toString("hex");
u={id:crypto.randomBytes(5).toString("hex"),name:nm,email:em,salt,ph:hp(pw,salt),role:first?"owner":"member",plan:first?"pro":"free",end:null,status:"active",vehicle:"sedan",color:COL[n%8],share:true};DB.users[u.id]=u;await save()}
return J({token:sig(u.id)})}
const t=String(b.tok||""),u0=DB.users[t.split(".")[0]];let me=null;
if(u0&&u0.status==="active"&&eq(sig(u0.id),t))me=u0;
if(!me)return J({err:"Please sign in again"},401);
if(b.a==="sync"){const l=b.loc;
if(me.share&&l&&Number.isFinite(l.lat)&&Number.isFinite(l.lng)&&Math.abs(l.lat)<=90&&Math.abs(l.lng)<=180)await S.setJSON("l-"+me.id,{lat:l.lat,lng:l.lng,v:Math.max(0,+l.v||0),h:Number.isFinite(l.h)?l.h:null,t:now});
const st=me.role!=="member",act=Object.values(DB.users).filter(x=>x.status==="active");
const vis=act.filter(x=>x.share||x.id===me.id).sort((a,c)=>(c.id===me.id)-(a.id===me.id)).slice(0,CAP[me.plan]);
const locs={};await Promise.all(vis.map(async x=>{const v=await S.get("l-"+x.id,{type:"json"});if(v)locs[x.id]=v}));
const pub=x=>({id:x.id,name:x.name,role:x.role,plan:x.plan,end:x.end,status:x.status,vehicle:x.vehicle,color:x.color,share:x.share,...(st?{email:x.email}:{})});
return J({me:me.id,circle:DB.circle,banner:DB.banner,code:st?DB.code:undefined,users:(st?Object.values(DB.users):act).map(pub),locs})}
if(b.a==="profile"){if(typeof b.name==="string"&&b.name.trim())me.name=b.name.trim().slice(0,40);
if(/^[a-z0-9]{2,12}$/.test(b.vehicle||""))me.vehicle=b.vehicle;if(/^#[0-9a-f]{6}$/i.test(b.color||""))me.color=b.color;
if(typeof b.share==="boolean"){me.share=b.share;if(!b.share)await S.delete("l-"+me.id)}
await save();return J({ok:1})}
if(b.a==="admin"){if(me.role==="member")return J({err:"Admins only"},403);const t=DB.users[b.id],own=me.role==="owner",days=864e5*Math.min(3650,+b.days||30);
switch(b.op){
case"plan":if(!t||!CAP[b.plan]||(t.role==="owner"&&!own))return J({err:"Not allowed"},403);t.plan=b.plan;t.end=b.plan==="free"||t.role==="owner"?null:now+days;break;
case"extend":if(!t||(t.role==="owner"&&!own))return J({err:"Not allowed"},403);if(t.plan==="free")t.plan="plus";t.end=Math.max(t.end||0,now)+days;break;
case"status":if(!t||t.role==="owner"||t.id===me.id||!["active","suspended"].includes(b.status))return J({err:"Not allowed"},403);t.status=b.status;if(b.status!=="active")await S.delete("l-"+t.id);break;
case"remove":if(!t||t.role==="owner"||t.id===me.id)return J({err:"Not allowed"},403);delete DB.users[t.id];await S.delete("l-"+t.id);break;
case"role":if(!own||!t||t.role==="owner"||!["admin","member"].includes(b.role))return J({err:"Only the owner can change roles"},403);t.role=b.role;break;
case"banner":DB.banner={id:rc(),text:String(b.text||"").slice(0,200)};break;
case"circle":DB.circle=String(b.name||"").slice(0,40)||"My Convoy";break;
case"code":DB.code=rc();break;
default:return J({err:"Unknown action"})}
await save();return J({ok:1})}
return J({err:"Unknown request"},404)};
export const config={path:"/api"};
