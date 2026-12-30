// 보스 레이드 (솔로). server.js 에서 require('./boss')(ctx) 로 불러온다.
module.exports=function({DT,ARENA_RADIUS,PLAYER_RADIUS,createFighter,io,BOSS_DROPS,getRaidBonus}){
  const R=46, MAXHP=600, GROGGY_PARRIES=3, GROGGY_TIME=4;
  const PAT={
    slam:{tele:0.9,recover:0.9,damage:30,range:175,arc:1.5,parry:true},
    sweep:{tele:1.0,recover:1.0,damage:24,range:155,arc:6.283,parry:false},
    charge:{tele:0.85,recover:1.1,damage:28,speed:820,time:0.45,width:110,parry:false}
  };
  const norm=(a)=>{while(a>Math.PI)a-=6.283185;while(a<-Math.PI)a+=6.283185;return a;};
  const emit=(room,e)=>io.to(room.code).emit('fx',e);
  const create=(code)=>{const b=createFighter('BOSS_'+code,'강철 거수',155,Math.PI,'#f97316',true,{},'knight','raid');b.isBoss=true;return b;};
  const reset=(b)=>{b.maxHp=MAXHP;b.hp=MAXHP;b.stamina=100;b.ai={mode:'idle',t:1.2,pat:null,parries:0,phase:1,hit:false,last:null};};
  function damagePlayer(room,b,p,dmg){
    const rb=getRaidBonus?getRaidBonus(room,p):null;
    if(rb&&rb.defReduce)dmg=Math.max(1,Math.round(dmg*(1-rb.defReduce)));
    p.hp=Math.max(0,p.hp-dmg);const a=Math.atan2(p.y-b.y,p.x-b.x);p.vx=Math.cos(a)*480;p.vy=Math.sin(a)*480;room.hitstop=0.09;
    if(p.hp<=0){p.state='dead';b.wins=3;room.winnerName=b.name;room.phase='match_over';room.phaseTimer=4;emit(room,{type:'ko',winnerId:b.id,loserId:p.id,x:p.x,y:p.y,damage:dmg});return;}
    p.state='stun';p.stateElapsed=0;p.stateTimer=0.45;p.attackKey=null;p.parryActive=false;p.queuedAction=null;
    emit(room,{type:'heavy_hit',targetId:p.id,attackerId:b.id,x:p.x,y:p.y,angle:a,damage:dmg});
  }
  function parried(room,b,p,reward){
    b.ai.parries++;b.stamina=Math.round(100*(1-b.ai.parries/GROGGY_PARRIES));
    p.stamina=Math.min(100,p.stamina+(reward||38));p.exhausted=false;p.state='idle';p.parryActive=false;p.parryRiposteBonus=true;room.hitstop=0.13;
    emit(room,{type:'parry',defenderId:p.id,attackerId:b.id,x:(p.x+b.x)/2,y:(p.y+b.y)/2});
    if(b.ai.parries>=GROGGY_PARRIES){b.ai.mode='groggy';b.ai.t=GROGGY_TIME;b.state='stun';emit(room,{type:'boss_msg',text:'그로기! 지금 몰아쳐!'});}
  }
  function strike(room,b,p){
    const P=PAT[b.ai.pat];
    emit(room,{type:'swing',kind:'heavy',id:b.id,x:b.x,y:b.y,angle:b.angle,arc:P.arc,range:P.range,windup:0.12});
    const dx=p.x-b.x,dy=p.y-b.y,dist=Math.hypot(dx,dy);
    if(dist>P.range+PLAYER_RADIUS||(P.arc<6&&Math.abs(norm(Math.atan2(dy,dx)-b.angle))>P.arc/2))return;
    if(p.iframeTimer>0){emit(room,{type:'evade',id:p.id,x:p.x,y:p.y});return;}
    if(P.parry&&p.state==='parry'&&p.parryActive){parried(room,b,p,(p.raidParryReward||38));return;}
    damagePlayer(room,b,p,Math.round(P.damage*(b.ai.phase===2?1.2:1)));
  }
  function choose(room,b,p,dist){
    let list=dist>230?['charge','charge','slam']:['slam','slam','sweep','charge'];
    let pat=list[Math.floor(Math.random()*list.length)];
    if(pat==='sweep'&&b.ai.last==='sweep')pat='slam';
    const P=PAT[pat],time=P.tele*(b.ai.phase===2?0.75:1);
    Object.assign(b.ai,{mode:'tele',pat,last:pat,t:time,hit:false});b.state='attack';b.vx=0;b.vy=0;
    emit(room,{type:'boss_tele',pattern:pat,x:b.x,y:b.y,angle:b.angle,time,range:P.range||P.speed*P.time,arc:P.arc||0,width:P.width||0});
  }
  function step(room,b){
    const p=room.fighters.find((o)=>!o.isBoss);
    if(room.phase!=='fight'||!p||b.state==='dead')return;
    const ai=b.ai;
    if(ai.phase===1&&b.hp<=b.maxHp/2){ai.phase=2;emit(room,{type:'boss_msg',text:'2페이즈! 더 빨라진다'});}
    ai.t-=DT;
    const dx=p.x-b.x,dy=p.y-b.y,dist=Math.hypot(dx,dy),to=Math.atan2(dy,dx);
    if(ai.mode==='idle'){b.state='idle';b.angle=to;const spd=dist>110?(ai.phase===2?150:110):0;b.vx=Math.cos(to)*spd;b.vy=Math.sin(to)*spd;if(ai.t<=0)choose(room,b,p,dist);}
    else if(ai.mode==='tele'){b.vx=0;b.vy=0;if(ai.t<=0){if(ai.pat==='charge'){ai.mode='charge';ai.t=PAT.charge.time;}else{strike(room,b,p);if(ai.mode==='tele'){ai.mode='recover';ai.t=PAT[ai.pat].recover*(ai.phase===2?0.75:1);}}}}
    else if(ai.mode==='charge'){b.vx=Math.cos(b.angle)*PAT.charge.speed;b.vy=Math.sin(b.angle)*PAT.charge.speed;if(!ai.hit&&dist<=PAT.charge.width/2+PLAYER_RADIUS){ai.hit=true;if(p.iframeTimer>0)emit(room,{type:'evade',id:p.id,x:p.x,y:p.y});else damagePlayer(room,b,p,Math.round(PAT.charge.damage*(ai.phase===2?1.2:1)));}if(ai.t<=0){ai.mode='recover';ai.t=PAT.charge.recover*(ai.phase===2?0.75:1);b.vx=0;b.vy=0;}}
    else if(ai.mode==='recover'){b.state='idle';b.vx*=0.8;b.vy*=0.8;if(ai.t<=0){ai.mode='idle';ai.t=ai.phase===2?0.25:0.55;}}
    else if(ai.mode==='groggy'){b.state='stun';b.vx=0;b.vy=0;if(ai.t<=0){ai.mode='idle';ai.t=0.5;ai.parries=0;b.stamina=100;b.state='idle';}}
    b.x+=b.vx*DT;b.y+=b.vy*DT;const d=Math.hypot(b.x,b.y),m=ARENA_RADIUS-R;if(d>m){b.x=b.x/d*m;b.y=b.y/d*m;}
  }
  function hit(room,att,def,dmg,groggyMult=1){
    const groggy=def.ai.mode==='groggy';if(groggy)dmg=Math.round(dmg*1.6*groggyMult);att.parryRiposteBonus=false;
    def.hp=Math.max(0,def.hp-dmg);room.hitstop=0.04;const a=Math.atan2(def.y-att.y,def.x-att.x);
    if(def.hp<=0){
      def.state='dead';att.wins=3;room.winnerName=att.name;room.phase='match_over';room.phaseTimer=4;room.hitstop=0.16;
      emit(room,{type:'ko',winnerId:att.id,loserId:def.id,x:def.x,y:def.y,damage:dmg});
      const pool=(BOSS_DROPS&&BOSS_DROPS[att.hero])||[];
      if(pool.length){const drop=pool[Math.floor(Math.random()*pool.length)];emit(room,{type:'boss_drop',winnerId:att.id,hero:att.hero,cat:drop.cat,itemId:drop.id,name:drop.name});}
      return;
    }
    emit(room,{type:groggy?'heavy_hit':'hit',targetId:def.id,attackerId:att.id,x:def.x,y:def.y,angle:a,damage:dmg});
  }
  return{R,create,reset,step,hit};
};
