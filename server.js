const express=require('express'), http=require('http'), path=require('path'), {Server}=require('socket.io');
const app=express(), server=http.createServer(app), io=new Server(server,{cors:{origin:'*'},pingInterval:10000,pingTimeout:10000});
app.use(express.static(path.join(__dirname,'public')));
app.get('/health',(_req,res)=>res.json({ok:true,rooms:rooms.size,queue:quickQueue.length}));
// 무기 스타일(PvP 100% 실력) 밸런스 표 — 클라이언트·검증 스크립트가 실서버 값으로 확인한다
app.get('/api/pvp-styles',(_req,res)=>res.json({names:STYLE_NAMES,base:PVP_BASE,styles:PVP_STYLES,raidClasses:HERO_CLASSES}));
// PR #5: 레이드 보스 도감 (기본 강철 거수 + 신규 잿빛 파수꾼 · 철갑 거병)
app.get('/api/bosses',(_req,res)=>res.json({default:'golem',bosses:boss.list(),drops:BOSS_DROPS}));
const TICK_RATE=60, DT=1/TICK_RATE, BROADCAST_EVERY=2, ARENA_RADIUS=380, PLAYER_RADIUS=22;
const MAX_HP=100, MAX_STAMINA=100, STAMINA_REGEN=30, STAMINA_DELAY=0.55, MOVE_SPEED=245;
// 레이드 전용 클래스 스탯(기존 그대로 유지). PvP·훈련 모드에서는 getStyle()이 PVP_BASE+PVP_STYLES를 돌려준다.
const HERO_CLASSES={ knight:{name:'기사',hp:110,speed:230,dmgMult:1.20,spdMult:0.86,rangeBonus:10,parryActive:0.22,parryReward:38,dodgeCost:24,dodgeSpd:580}, ninja:{name:'닌자',hp:90,speed:285,dmgMult:0.82,spdMult:1.28,rangeBonus:-4,parryActive:0.20,parryReward:34,dodgeCost:17,dodgeSpd:680}, guardian:{name:'수호자',hp:115,speed:215,dmgMult:0.95,spdMult:0.94,rangeBonus:2,parryActive:0.30,parryReward:48,dodgeCost:26,dodgeSpd:540} };
const normHero=(h)=>HERO_CLASSES[h]?h:'knight';
const DEFAULT_GEAR={knight:{weapon:'k_iron',armor:'k_chain',shield:'k_wood'},ninja:{weapon:'n_iron',armor:'n_cloth',shield:'n_scarf'},guardian:{weapon:'g_axe',armor:'g_bronze',shield:'g_tower'}};
const GEAR_STATS={
  knight:{weapons:{k_iron:{},k_silver:{dmgMult:.08},k_gold:{dmgMult:.15,groggyMult:.10},k_rune:{dmgMult:.11},k_dusk:{dmgMult:.19,groggyMult:.08},k_colossus:{dmgMult:.24,groggyMult:.20},k_cinder:{dmgMult:.27,groggyMult:.22}},armors:{k_chain:{},k_plate:{hp:20},k_lion:{hp:35,parryReward:8},k_guard:{hp:26},k_dragon:{hp:42,parryReward:5},k_behemoth:{hp:55},k_ashplate:{hp:62}},shields:{k_wood:{},k_buckler:{parryActive:.03},k_aegis:{parryActive:.06,parryReward:10},k_cross:{parryActive:.04},k_radiant:{parryActive:.07,parryReward:8}}},
  ninja:{weapons:{n_iron:{},n_jade:{dmgMult:.10},n_blood:{dmgMult:.18,groggyMult:.10},n_storm:{dmgMult:.12},n_moon:{dmgMult:.20,groggyMult:.08},n_fang:{dmgMult:.28,groggyMult:.15},n_cinder:{dmgMult:.32,groggyMult:.18}},armors:{n_cloth:{},n_shadow:{hp:15,dodgeCost:-3},n_night:{hp:28,dodgeCost:-5},n_mist:{hp:18,dodgeCost:-4},n_void:{hp:34,dodgeCost:-7},n_ember:{hp:42,dodgeCost:-6},n_ash:{hp:48,dodgeCost:-8}},shields:{n_scarf:{},n_azure:{parryActive:.03},n_gold:{parryActive:.06,groggyMult:.12},n_silk:{parryActive:.04},n_thunder:{parryActive:.07,groggyMult:.08}}},
  guardian:{weapons:{g_axe:{},g_war:{dmgMult:.09,groggyMult:.08},g_sun:{dmgMult:.16,groggyMult:.18},g_rampart:{dmgMult:.11,groggyMult:.06},g_quake:{dmgMult:.19,groggyMult:.15},g_crusher:{dmgMult:.25,groggyMult:.28},g_cinder:{dmgMult:.29,groggyMult:.32}},armors:{g_bronze:{},g_iron:{hp:25},g_royal:{hp:45,parryReward:10},g_fortress:{hp:30},g_draconic:{hp:50,parryReward:8},g_titan:{hp:70},g_ash:{hp:80}},shields:{g_tower:{},g_gate:{parryActive:.04},g_bastion:{parryActive:.08,parryReward:12},g_bulwark:{parryActive:.05},g_citadel:{parryActive:.09,parryReward:10}}}
};
// 보스별 전용 드롭 (PR #5: golem 기존 유지 + warden 신규 6종)
const BOSS_DROPS={
  golem:{
    knight:[{cat:'weapons',id:'k_colossus',name:'거수의 심장 대검'},{cat:'armors',id:'k_behemoth',name:'강철 거수 갑주'}],
    ninja:[{cat:'weapons',id:'n_fang',name:'거수 송곳니 태도'},{cat:'armors',id:'n_ember',name:'잔불의 닌자복'}],
    guardian:[{cat:'weapons',id:'g_crusher',name:'거인 분쇄기'},{cat:'armors',id:'g_titan',name:'강철 거인의 외피'}]
  },
  warden:{
    knight:[{cat:'weapons',id:'k_cinder',name:'잿빛 심판 대검'},{cat:'armors',id:'k_ashplate',name:'잿빛 파수꾼 판금'}],
    ninja:[{cat:'weapons',id:'n_cinder',name:'잿불의 쌍도'},{cat:'armors',id:'n_ash',name:'재그림자 닌자복'}],
    guardian:[{cat:'weapons',id:'g_cinder',name:'파수꾼의 잿빛 도끼'},{cat:'armors',id:'g_ash',name:'철갑 거병의 판갑'}]
  }
};
const normGear=(g={},hero='knight')=>{const h=normHero(hero),d=DEFAULT_GEAR[h],gs=GEAR_STATS[h];const pick=(c,v)=>(gs[c]&&gs[c][v]?v:d[c]);return{weapon:pick('weapons',String(g.weapon||'')),armor:pick('armors',String(g.armor||'')),shield:pick('shields',String(g.shield||''))};};
// 레이드 전용: 레벨·자유 능력치(SP) 성장 보정 (PvP 방에서는 절대 적용되지 않음)
function levelBonus(f){const lv=Math.max(1,Math.min(99,(f.lv|0)||1));const sp=f.sp&&typeof f.sp==='object'?f.sp:{};const g=(k)=>Math.max(0,Math.min(60,(sp[k]|0)||0));
  return{hp:(lv-1)*4+g('hp')*6,dmg:1+(lv-1)*0.015+g('atk')*0.02,def:Math.min(0.35,(lv-1)*0.004+g('def')*0.01),spd:1+(lv-1)*0.003+g('spd')*0.004};}
function getRaidBonus(room,f){if(!room||room.mode!=='raid'||f.isBoss)return{hp:0,dmgMult:1,groggyMult:1,parryActive:0,parryReward:0,dodgeCost:0,defReduce:0,spdMult:1};const h=normHero(f.hero),gs=GEAR_STATS[h],g=f.gear||DEFAULT_GEAR[h],ps=[gs.weapons[g.weapon]||{},gs.armors[g.armor]||{},gs.shields[g.shield]||{}],sum=(k)=>ps.reduce((a,o)=>a+(o[k]||0),0);const lb=f.lv?levelBonus(f):{hp:0,dmg:1,def:0,spd:1};return{hp:sum('hp')+lb.hp,dmgMult:(1+sum('dmgMult'))*lb.dmg,groggyMult:1+sum('groggyMult'),parryActive:sum('parryActive'),parryReward:sum('parryReward'),dodgeCost:sum('dodgeCost'),defReduce:lb.def,spdMult:lb.spd};}
const LIGHT_PARRY_STUN=0.90, HEAVY_PARRY_STUN=0.60, OOS_KNOCKDOWN_STUN=1.35, FEINT_WINDOW=0.18, FEINT_STAMINA=10;
const ATTACK_DATA={ light1:{kind:'light',combo:1,stamina:18,windup:.11,active:.11,recovery:.24,comboWindow:.36,range:78,arc:1.85,damage:9,knockback:180,lunge:250,stun:.16,hitstop:.045}, light2:{kind:'light',combo:2,stamina:24,windup:.11,active:.11,recovery:.27,comboWindow:.36,range:82,arc:1.95,damage:11,knockback:220,lunge:270,stun:.18,hitstop:.05}, light3:{kind:'light',combo:3,stamina:32,windup:.16,active:.13,recovery:.42,comboWindow:0,range:90,arc:2.15,damage:14,knockback:380,lunge:340,stun:.28,hitstop:.075}, heavy:{kind:'heavy',combo:0,stamina:28,windup:.36,active:.15,recovery:.36,comboWindow:0,range:108,arc:2.55,damage:30,knockback:540,lunge:430,stun:.46,hitstop:.11} };
const DODGE_CFG={stamina:24,duration:.29,iframes:.24,speed:590,cooldown:.12}, PARRY_CFG={stamina:16,active:.22,duration:.44,stunInflicted:.9,staminaReward:38,hitstop:.13};
// PR #4: 이동 감속·조향 (밸런스 수치 아님 — 손맛 조율용)
// 손을 뗀 입력(len<0.08)은 빠르게 착지(0.52), 이동 중 가속(0.32)은 기존 그대로. 공격 중에는 제한된 속도로만 미세 조향.
const IDLE_MOVE_ACCEL=0.32, IDLE_STOP_ACCEL=0.52, IDLE_RELEASE_DEADZONE=0.08, ATTACK_STEER_RATE=1.1;
// ---- PR #3: PvP 100% 실력 '무기 스타일' ----
// 기존 hero 키(knight/ninja/guardian)는 호환용으로 그대로 두고 UI 표기만 무기 스타일로 노출
const STYLE_NAMES={knight:'대검 스타일',ninja:'쌍도 스타일',guardian:'방패도끼 스타일'};
// PvP 공통 스탯: 3스타일 100% 동일 (HP·공격력·이동속도·회피·패링 판정/보상·스태미나·스턴)
const PVP_BASE={hp:MAX_HP,speed:MOVE_SPEED,dmgMult:1,parryActive:PARRY_CFG.active,parryReward:PARRY_CFG.staminaReward,dodgeCost:DODGE_CFG.stamina,dodgeSpd:DODGE_CFG.speed};
// PvP 스타일 차이 = 리치(rangeBonus)·공격 속도(spdMult)·모션 타이밍(windup/active/recovery 배율)뿐
const PVP_STYLES={
  knight:{name:STYLE_NAMES.knight,rangeBonus:18,spdMult:0.90,windupMult:1.06,activeMult:1.10,recoveryMult:0.98},
  ninja:{name:STYLE_NAMES.ninja,rangeBonus:-8,spdMult:1.14,windupMult:0.90,activeMult:0.92,recoveryMult:1.04},
  guardian:{name:STYLE_NAMES.guardian,rangeBonus:4,spdMult:1.00,windupMult:1.00,activeMult:1.10,recoveryMult:0.94}
};
// 레이드 방은 기존 HERO_CLASSES 그대로, 그 외(PvP·훈련병)는 PVP_BASE+PVP_STYLES
function getStyle(room,hero){const h=normHero(hero);return room&&room.mode==='raid'?HERO_CLASSES[h]:Object.assign({},PVP_BASE,PVP_STYLES[h]);}
// 스타일별 공격 모션 타이밍: 공격 속도(spdMult) × 모션 배율(windup/active/recovery)
function atkTiming(st,atk){const sp=st.spdMult||1,wu=atk.windup*(st.windupMult||1)/sp,ac=atk.active*(st.activeMult||1)/sp,rc=atk.recovery*(st.recoveryMult||1)/sp;return{windup:wu,active:ac,recovery:rc,total:wu+ac+rc};}
const clamp=(v,a,b)=>(v<a?a:v>b?b:v), normAngle=(a)=>{while(a>Math.PI)a-=6.283185;while(a<-Math.PI)a+=6.283185;return a;};
const boss=require('./boss')({DT,ARENA_RADIUS,PLAYER_RADIUS,createFighter,io,BOSS_DROPS,getRaidBonus});
const rooms=new Map(), socketToRoom=new Map(), quickQueue=[];
function makeRoomCode(){const ch='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let c='';for(let i=0;i<4;i++)c+=ch[Math.floor(Math.random()*ch.length)];return rooms.has(c)?makeRoomCode():c;}
function createFighter(id,name,sx,sa,color,isBot=false,gear={},hero='knight',mode='pvp'){const h=normHero(hero),hc=getStyle({mode},h);return{id,name:String(name||'도전자').slice(0,12),color,isBot,hero:h,gear:normGear(gear,h),raidParryReward:hc.parryReward,maxHp:hc.hp,hp:hc.hp,x:sx,y:0,vx:0,vy:0,angle:sa,stamina:MAX_STAMINA,staminaDelay:0,exhausted:false,wins:0,state:'idle',stateTimer:0,stateElapsed:0,attackKey:null,attackHit:false,comboStep:0,comboTimer:0,dodgeCooldown:0,iframeTimer:0,parryActive:false,parryRiposteBonus:false,input:{mx:0,my:0,aim:null},queuedAction:null,botCooldown:.6,botStrafeDir:1,botStrafeTimer:1.2};}
function resetRound(room){room.phase='countdown';room.phaseTimer=1.6;room.hitstop=0;room.round+=1;room.fighters.forEach((f,i)=>{const hc=getStyle(room,f.hero);f.x=i===0?-155:155;f.y=0;f.vx=0;f.vy=0;f.angle=i===0?0:Math.PI;const rb=getRaidBonus(room,f);f.maxHp=hc.hp+rb.hp;f.hp=f.maxHp;f.raidParryReward=hc.parryReward+rb.parryReward;f.stamina=MAX_STAMINA;f.staminaDelay=0;f.exhausted=false;f.state='idle';f.stateTimer=0;f.stateElapsed=0;f.attackKey=null;f.attackHit=false;f.comboStep=0;f.comboTimer=0;f.dodgeCooldown=0;f.iframeTimer=0;f.parryActive=false;f.parryRiposteBonus=false;f.queuedAction=null;f.botCooldown=.7;if(f.isBoss)boss.reset(f);});io.to(room.code).emit('fx',{type:'round_start',round:room.round});}
function createRoom(code,mode='pvp'){const r={code,mode,fighters:[],phase:'waiting',phaseTimer:0,round:0,hitstop:0,tickCount:0,winnerName:null};rooms.set(code,r);return r;}
function spendStamina(f,a){f.stamina=Math.max(0,f.stamina-a);f.staminaDelay=STAMINA_DELAY;if(f.stamina<=0)f.exhausted=true;}

function resolveHit(room,att,def,atk){
        const ah=getStyle(room,att.hero), dh=getStyle(room,def.hero), arb=getRaidBonus(room,att), drb=getRaidBonus(room,def);
        if(def.iframeTimer>0){io.to(room.code).emit('fx',{type:'evade',id:def.id,x:def.x,y:def.y});return;}
        if(def.state==='parry'&&def.parryActive){
                  att.attackHit=true;att.state='stun';att.stateElapsed=0;
                  const isOos=att.exhausted;att.stateTimer=isOos?OOS_KNOCKDOWN_STUN:(atk.kind==='light'?LIGHT_PARRY_STUN:HEAVY_PARRY_STUN);
                  att.attackKey=null;const pa=Math.atan2(att.y-def.y,att.x-def.x);
                  att.vx=Math.cos(pa)*(isOos?420:320);att.vy=Math.sin(pa)*(isOos?420:320);
                  def.stamina=Math.min(MAX_STAMINA,def.stamina+dh.parryReward+drb.parryReward);def.staminaDelay=0;def.exhausted=false;
                  def.state='idle';def.parryActive=false;def.parryRiposteBonus=true;room.hitstop=PARRY_CFG.hitstop;
                  io.to(room.code).emit('fx',{type:'parry',lightParry:atk.kind==='light',oos:isOos,defenderId:def.id,attackerId:att.id,x:(att.x+def.x)/2,y:(att.y+def.y)/2});return;
        }
        if(def.isBoss){att.attackHit=true;boss.hit(room,att,def,Math.round(atk.damage*ah.dmgMult*arb.dmgMult),arb.groggyMult);return;}
        att.attackHit=true;let dmg=Math.round(atk.damage*ah.dmgMult*arb.dmgMult),riposte=false;if(drb.defReduce)dmg=Math.max(1,Math.round(dmg*(1-drb.defReduce)));
        if(def.state==='stun'&&att.parryRiposteBonus){dmg=Math.round(dmg*1.6);riposte=true;att.parryRiposteBonus=false;}else if(att.parryRiposteBonus)att.parryRiposteBonus=false;
        def.hp=Math.max(0,def.hp-dmg);const pa=Math.atan2(def.y-att.y,def.x-att.x);
        def.vx=Math.cos(pa)*atk.knockback;def.vy=Math.sin(pa)*atk.knockback;room.hitstop=riposte?.13:atk.hitstop;
        if(def.hp<=0){def.state='dead';att.wins+=1;room.hitstop=.16;io.to(room.code).emit('fx',{type:'ko',winnerId:att.id,loserId:def.id,x:def.x,y:def.y,damage:dmg,riposte});room.winnerName=att.name;room.phase=att.wins>=3?'match_over':'round_over';room.phaseTimer=att.wins>=3?4:2.4;}
        else{def.state='stun';def.stateElapsed=0;def.stateTimer=atk.stun;def.attackKey=null;def.parryActive=false;io.to(room.code).emit('fx',{type:atk.kind==='heavy'||riposte?'heavy_hit':'hit',targetId:def.id,attackerId:att.id,x:def.x,y:def.y,angle:pa,damage:dmg,riposte});}
}
function stepFighter(room,f){
        const hc=getStyle(room,f.hero),rb=getRaidBonus(room,f);f.stateElapsed+=DT;
        if(f.iframeTimer>0)f.iframeTimer=Math.max(0,f.iframeTimer-DT);
        if(f.dodgeCooldown>0&&f.state!=='dodge')f.dodgeCooldown=Math.max(0,f.dodgeCooldown-DT);
        if(f.comboTimer>0&&f.state==='idle'){f.comboTimer=Math.max(0,f.comboTimer-DT);if(f.comboTimer===0)f.comboStep=0;}
        if(f.staminaDelay>0)f.staminaDelay=Math.max(0,f.staminaDelay-DT);
        else if(f.state==='idle'){f.stamina=Math.min(MAX_STAMINA,f.stamina+(f.exhausted?STAMINA_REGEN*.68:STAMINA_REGEN)*DT);if(f.exhausted&&f.stamina>=40)f.exhausted=false;}
        else if(f.state==='stun')f.stamina=Math.min(MAX_STAMINA,f.stamina+STAMINA_REGEN*.35*DT);
        if(f.state==='attack'){
                  const atk=ATTACK_DATA[f.attackKey];
                  if(atk){const tm=atkTiming(hc,atk),wu=tm.windup,ac=tm.active;
                                if(f.input.aim!==null&&Number.isFinite(f.input.aim)&&f.stateElapsed<=wu+ac){const maxTurn=ATTACK_STEER_RATE*DT;f.angle+=clamp(normAngle(f.input.aim-f.angle),-maxTurn,maxTurn);}
                                if(f.stateElapsed>=wu&&f.stateElapsed<=wu+ac&&!f.attackHit){
                                              if(atk.kind==='heavy'&&Math.hypot(f.vx,f.vy)<120){f.vx=Math.cos(f.angle)*atk.lunge;f.vy=Math.sin(f.angle)*atk.lunge;}
                                              const t=room.fighters.find((o)=>o.id!==f.id&&o.state!=='dead');
                                              if(t){const dx=t.x-f.x,dy=t.y-f.y,dist=Math.hypot(dx,dy);if(dist<=atk.range+hc.rangeBonus+(t.isBoss?boss.R:PLAYER_RADIUS)&&Math.abs(normAngle(Math.atan2(dy,dx)-f.angle))<=atk.arc/2+.25)resolveHit(room,f,t,atk);}}}
                  f.stateTimer-=DT;f.vx*=.84;f.vy*=.84;if(f.stateTimer<=0){f.state='idle';f.attackKey=null;if(f.queuedAction){const q=f.queuedAction;f.queuedAction=null;triggerAction(room,f,q);}}
                }else if(f.state==='dodge'){f.stateTimer-=DT;f.vx*=.94;f.vy*=.94;if(f.stateTimer<=0){f.state='idle';if(f.queuedAction){const q=f.queuedAction;f.queuedAction=null;triggerAction(room,f,q);}}}
        else if(f.state==='parry'){f.stateTimer-=DT;f.parryActive=f.stateElapsed<=hc.parryActive+rb.parryActive;f.vx*=.82;f.vy*=.82;if(f.stateTimer<=0){f.parryActive=false;f.state='idle';if(f.queuedAction){const q=f.queuedAction;f.queuedAction=null;triggerAction(room,f,q);}}}
        else if(f.state==='stun'){f.stateTimer-=DT;f.vx*=.86;f.vy*=.86;if(f.stateTimer<=0)f.state='idle';}
        else if(f.state==='idle'){let mx=f.input.mx,my=f.input.my,len=Math.hypot(mx,my);if(len>1){mx/=len;my/=len;}const spd=(f.exhausted?hc.speed*.72:hc.speed)*(rb.spdMult||1);const release=len<IDLE_RELEASE_DEADZONE;if(release){mx=0;my=0;}const acc=release?IDLE_STOP_ACCEL:IDLE_MOVE_ACCEL;f.vx+=(mx*spd-f.vx)*acc;f.vy+=(my*spd-f.vy)*acc;if(f.input.aim!==null&&Number.isFinite(f.input.aim))f.angle=f.input.aim;else if(len>.15)f.angle=Math.atan2(my,mx);}
        else{f.vx*=.88;f.vy*=.88;}
        f.x+=f.vx*DT;f.y+=f.vy*DT;const d=Math.hypot(f.x,f.y),maxR=ARENA_RADIUS-PLAYER_RADIUS;if(d>maxR){f.x=(f.x/d)*maxR;f.y=(f.y/d)*maxR;f.vx*=.3;f.vy*=.3;}
}
function triggerAction(room,f,action){
        const hc=getStyle(room,f.hero),rb=getRaidBonus(room,f);if(room.phase!=='fight'||f.state==='dead'||f.state==='stun')return;
        if(action==='feint'&&f.state==='attack'&&f.attackKey==='heavy'&&f.stateElapsed<=FEINT_WINDOW&&f.stamina>=FEINT_STAMINA){spendStamina(f,FEINT_STAMINA);f.state='idle';f.attackKey=null;f.stateTimer=0;f.queuedAction=null;io.to(room.code).emit('fx',{type:'feint',id:f.id,x:f.x,y:f.y});return;}
        if(f.state==='attack'){const atk=ATTACK_DATA[f.attackKey],tm=atk?atkTiming(hc,atk):null;if(action==='light'&&atk&&atk.kind==='light'&&f.stateElapsed>=tm.windup+tm.active*.5)f.queuedAction='light';else if(f.stateElapsed>=(tm?tm.windup+tm.active:.2))f.queuedAction=action;return;}
        if(f.state==='dodge'||f.state==='parry'){if(f.stateTimer<.12)f.queuedAction=action;return;}
        if(action==='light'){let nk='light1';if(f.comboTimer>0&&f.comboStep===1)nk='light2';else if(f.comboTimer>0&&f.comboStep===2)nk='light3';const atk=ATTACK_DATA[nk];if(f.stamina<(f.exhausted?18:8))return;spendStamina(f,atk.stamina);f.state='attack';f.attackKey=nk;f.attackHit=false;f.comboStep=atk.combo;f.comboTimer=atk.comboWindow;f.stateElapsed=0;const tm=atkTiming(hc,atk);f.stateTimer=tm.total;if(f.input.aim!==null&&Number.isFinite(f.input.aim))f.angle=f.input.aim;f.vx=Math.cos(f.angle)*atk.lunge;f.vy=Math.sin(f.angle)*atk.lunge;io.to(room.code).emit('fx',{type:'swing',kind:'light',combo:atk.combo,id:f.id,x:f.x,y:f.y,angle:f.angle,arc:atk.arc,range:atk.range+hc.rangeBonus,windup:tm.windup,active:tm.active});}
        else if(action==='heavy'){const atk=ATTACK_DATA.heavy;if(f.stamina<14)return;spendStamina(f,atk.stamina);f.state='attack';f.attackKey='heavy';f.attackHit=false;f.comboStep=0;f.comboTimer=0;f.stateElapsed=0;const tm=atkTiming(hc,atk);f.stateTimer=tm.total;if(f.input.aim!==null&&Number.isFinite(f.input.aim))f.angle=f.input.aim;f.vx=Math.cos(f.angle)*60;f.vy=Math.sin(f.angle)*60;io.to(room.code).emit('fx',{type:'swing',kind:'heavy',unblockable:true,combo:0,id:f.id,x:f.x,y:f.y,angle:f.angle,arc:atk.arc,range:atk.range+hc.rangeBonus,windup:tm.windup,active:tm.active});}
        else if(action==='dodge'){if(f.dodgeCooldown>0||f.stamina<hc.dodgeCost)return;spendStamina(f,Math.max(8,hc.dodgeCost+rb.dodgeCost));const hm=Math.hypot(f.input.mx,f.input.my)>.15,da=hm?Math.atan2(f.input.my,f.input.mx):f.angle;f.angle=da;f.state='dodge';f.stateElapsed=0;f.stateTimer=DODGE_CFG.duration;f.iframeTimer=DODGE_CFG.iframes;f.dodgeCooldown=DODGE_CFG.cooldown;f.vx=Math.cos(da)*hc.dodgeSpd*(rb.spdMult||1);f.vy=Math.sin(da)*hc.dodgeSpd*(rb.spdMult||1);io.to(room.code).emit('fx',{type:'dodge',id:f.id,x:f.x,y:f.y,angle:da});}
        else if(action==='parry'){if(f.stamina<PARRY_CFG.stamina)return;spendStamina(f,PARRY_CFG.stamina);f.state='parry';f.stateElapsed=0;f.stateTimer=PARRY_CFG.duration;f.parryActive=true;if(f.input.aim!==null&&Number.isFinite(f.input.aim))f.angle=f.input.aim;f.vx*=.25;f.vy*=.25;io.to(room.code).emit('fx',{type:'parry_stance',id:f.id,x:f.x,y:f.y,angle:f.angle});}
}
function updateBot(room,bot,en){
        if(room.phase!=='fight'||bot.state==='dead'||!en){bot.input.mx=0;bot.input.my=0;return;}
        const dx=en.x-bot.x,dy=en.y-bot.y,dist=Math.hypot(dx,dy),to=Math.atan2(dy,dx);bot.input.aim=to;bot.botStrafeTimer-=DT;
        if(bot.botStrafeTimer<=0){bot.botStrafeDir=Math.random()<.5?-1:1;bot.botStrafeTimer=.8+Math.random()*1.1;}bot.botCooldown-=DT;
        if(en.state==='attack'&&dist<120&&bot.state==='idle'&&bot.botCooldown<=.15){const r=Math.random();if(r<.035&&bot.stamina>=PARRY_CFG.stamina){triggerAction(room,bot,'parry');bot.botCooldown=.65;return;}if(r<.065&&bot.stamina>=24){bot.input.mx=-Math.cos(to)+Math.cos(to+1.57)*bot.botStrafeDir;bot.input.my=-Math.sin(to)+Math.sin(to+1.57)*bot.botStrafeDir;triggerAction(room,bot,'dodge');bot.botCooldown=.65;return;}}
        if(dist>82){bot.input.mx=Math.cos(to)*.85+Math.cos(to+1.57)*.35*bot.botStrafeDir;bot.input.my=Math.sin(to)*.85+Math.sin(to+1.57)*.35*bot.botStrafeDir;}
        else if(dist<50){bot.input.mx=-Math.cos(to)*.6+Math.cos(to+1.57)*.5*bot.botStrafeDir;bot.input.my=-Math.sin(to)*.6+Math.sin(to+1.57)*.5*bot.botStrafeDir;}
        else{bot.input.mx=Math.cos(to+1.57)*.65*bot.botStrafeDir;bot.input.my=Math.sin(to+1.57)*.65*bot.botStrafeDir;}
        if(bot.state==='idle'&&bot.botCooldown<=0&&dist<105&&bot.stamina>=20){if(en.state==='stun'){triggerAction(room,bot,'heavy');bot.botCooldown=.9;}else if(Math.random()<.32&&bot.stamina>=32){triggerAction(room,bot,'heavy');bot.botCooldown=.95+Math.random()*.55;}else{triggerAction(room,bot,'light');bot.botCooldown=.34+Math.random()*.45;}}
}
function resolveOverlap(room){if(room.fighters.length<2)return;const a=room.fighters[0],b=room.fighters[1],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),md=PLAYER_RADIUS*2;if(a.isBoss||b.isBoss){const bs=b.isBoss?b:a,pl=b.isBoss?a:b,sx=bs.x-pl.x,sy=bs.y-pl.y,sd=Math.hypot(sx,sy),m=PLAYER_RADIUS+boss.R;if(sd>.001&&sd<m&&bs.ai.mode!=='charge'){pl.x=bs.x-sx/sd*m;pl.y=bs.y-sy/sd*m;}return;}if(d>.001&&d<md){const pu=(md-d)/2,nx=dx/d,ny=dy/d;a.x-=nx*pu;a.y-=ny*pu;b.x+=nx*pu;b.y+=ny*pu;}}
function serializeRoom(room){return{code:room.code,mode:room.mode,pvp:room.mode!=='raid',bossId:room.mode==='raid'?room.bossId:undefined,phase:room.phase,phaseTimer:Number(room.phaseTimer.toFixed(2)),round:room.round,winnerName:room.winnerName,arenaRadius:ARENA_RADIUS,fighters:room.fighters.map((f)=>{const st=getStyle(room,f.hero);return{id:f.id,name:f.name,color:f.color,isBot:f.isBot,isBoss:Boolean(f.isBoss),bossKind:f.bossKind||undefined,bossPhase:f.isBoss&&f.ai?f.ai.phase:undefined,hero:f.hero,style:STYLE_NAMES[normHero(f.hero)],rangeBonus:st.rangeBonus,atkSpd:st.spdMult,gear:f.gear,maxHp:f.maxHp,x:Number(f.x.toFixed(1)),y:Number(f.y.toFixed(1)),angle:Number(f.angle.toFixed(3)),hp:f.hp,stamina:Math.round(f.stamina),wins:f.wins,state:f.state,stateTimer:Number(f.stateTimer.toFixed(2)),attackKey:f.attackKey,iframe:f.iframeTimer>0,parryActive:f.parryActive,riposteReady:f.parryRiposteBonus,exhausted:f.exhausted};})};}
setInterval(()=>{for(const room of rooms.values()){if(!room.fighters.length)continue;if(room.hitstop>0){room.hitstop=Math.max(0,room.hitstop-DT);room.tickCount++;if(room.tickCount%BROADCAST_EVERY===0)io.to(room.code).emit('state',serializeRoom(room));continue;}if(room.phase==='countdown'){room.phaseTimer-=DT;if(room.phaseTimer<=0){room.phase='fight';io.to(room.code).emit('fx',{type:'fight'});}}else if(room.phase==='round_over'){room.phaseTimer-=DT;if(room.phaseTimer<=0)resetRound(room);}else if(room.phase==='match_over'){room.phaseTimer-=DT;if(room.phaseTimer<=0){room.fighters.forEach((f)=>f.wins=0);room.round=0;room.winnerName=null;resetRound(room);}}for(const f of room.fighters){if(f.isBoss){boss.step(room,f);continue;}if(f.isBot)updateBot(room,f,room.fighters.find((o)=>o.id!==f.id));stepFighter(room,f);}resolveOverlap(room);room.tickCount++;if(room.tickCount%BROADCAST_EVERY===0)io.to(room.code).emit('state',serializeRoom(room));}},1000/TICK_RATE);
function leaveRoom(s){const qi=quickQueue.indexOf(s);if(qi>=0)quickQueue.splice(qi,1);const c=socketToRoom.get(s.id);if(!c)return;socketToRoom.delete(s.id);s.leave(c);const r=rooms.get(c);if(!r)return;r.fighters=r.fighters.filter((f)=>f.id!==s.id);if(!r.fighters.some((f)=>!f.isBot))rooms.delete(c);else{r.phase='waiting';r.round=0;r.winnerName=null;r.fighters.forEach((f)=>f.wins=0);io.to(c).emit('room_info',{code:c,notice:'상대가 퇴장했습니다. 대기 중...'});io.to(c).emit('state',serializeRoom(r));}}
io.on('connection',(s)=>{
        s.on('join_bot',({name,gear,hero}={})=>{leaveRoom(s);const c=makeRoomCode(),r=createRoom(c,'bot');const bh=['knight','ninja','guardian'][Math.floor(Math.random()*3)];r.fighters.push(createFighter(s.id,name||'도전자',-155,0,'#5eead4',false,gear,hero,'bot'),createFighter('BOT_'+c,'훈련병 AI',155,Math.PI,'#fb7185',true,{},bh,'bot'));s.join(c);socketToRoom.set(s.id,c);s.emit('joined',{code:c,myId:s.id,mode:'bot'});resetRound(r);});
  s.on('join_raid',({name,gear,hero,lv,sp,boss:bossId}={})=>{leaveRoom(s);const c=makeRoomCode(),r=createRoom(c,'raid');const bid=boss.BOSSES[bossId]?bossId:'golem';r.bossId=bid;r.fighters.push(createFighter(s.id,name||'도전자',-155,0,'#5eead4',false,gear,hero,'raid'),boss.create(c,bid));const f=r.fighters[0];f.lv=Math.max(1,Math.min(99,Math.floor(Number(lv))||1));const sIn=sp&&typeof sp==='object'?sp:{},sv=(k)=>Math.max(0,Math.min(60,Math.floor(Number(sIn[k]))||0));f.sp={hp:sv('hp'),atk:sv('atk'),def:sv('def'),spd:sv('spd')};s.join(c);socketToRoom.set(s.id,c);s.emit('joined',{code:c,myId:s.id,mode:'raid',bossId:bid});resetRound(r);});
  s.on('create_room',({name,gear,hero}={})=>{leaveRoom(s);const c=makeRoomCode(),r=createRoom(c,'pvp');r.fighters.push(createFighter(s.id,name||'도전자 1',-155,0,'#5eead4',false,gear,hero));s.join(c);socketToRoom.set(s.id,c);s.emit('joined',{code:c,myId:s.id,mode:'pvp'});io.to(c).emit('state',serializeRoom(r));});
  s.on('join_room',({code,name,gear,hero}={})=>{const cl=String(code||'').trim().toUpperCase(),r=rooms.get(cl);if(!r)return s.emit('error_msg','존재하지 않는 방 코드입니다.');if(r.mode!=='pvp'||r.fighters.length>=2)return s.emit('error_msg','입장할 수 없는 방입니다.');leaveRoom(s);r.fighters.push(createFighter(s.id,name||'도전자 2',155,Math.PI,'#fbbf24',false,gear,hero));s.join(cl);socketToRoom.set(s.id,cl);s.emit('joined',{code:cl,myId:s.id,mode:'pvp'});resetRound(r);});
  s.on('quick_match',({name,gear,hero}={})=>{leaveRoom(s);s.data.name=String(name||'도전자').slice(0,12);s.data.gear=normGear(gear,hero);s.data.hero=normHero(hero);if(quickQueue.length>0){const pe=quickQueue.shift();if(pe.connected&&pe.id!==s.id){const c=makeRoomCode(),r=createRoom(c,'pvp');r.fighters.push(createFighter(pe.id,pe.data.name||'도전자 1',-155,0,'#5eead4',false,pe.data.gear,pe.data.hero),createFighter(s.id,s.data.name||'도전자 2',155,Math.PI,'#fbbf24',false,s.data.gear,s.data.hero));pe.join(c);s.join(c);socketToRoom.set(pe.id,c);socketToRoom.set(s.id,c);pe.emit('joined',{code:c,myId:pe.id,mode:'pvp'});s.emit('joined',{code:c,myId:s.id,mode:'pvp'});resetRound(r);return;}}quickQueue.push(s);s.emit('queue_waiting');});
  s.on('input',(p={})=>{const c=socketToRoom.get(s.id);if(!c)return;const r=rooms.get(c);if(!r)return;const f=r.fighters.find((x)=>x.id===s.id);if(!f)return;f.input.mx=clamp(Number(p.mx)||0,-1,1);f.input.my=clamp(Number(p.my)||0,-1,1);f.input.aim=Number.isFinite(p.aim)?Number(p.aim):null;});
  s.on('action',(p={})=>{const c=socketToRoom.get(s.id);if(!c)return;const r=rooms.get(c);if(!r)return;const f=r.fighters.find((x)=>x.id===s.id);if(!f)return;if(['light','heavy','dodge','parry','feint'].includes(p.type))triggerAction(r,f,p.type);});
  s.on('leave_room',()=>leaveRoom(s));s.on('disconnect',()=>leaveRoom(s));
});
const PORT=process.env.PORT||3000;server.listen(PORT,()=>console.log('Iron Arena v4 listening on port '+PORT));
