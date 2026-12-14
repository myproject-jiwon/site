const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const intro = document.getElementById("intro");
const mapMenu = document.getElementById("mapMenu");
const mapGrid = document.getElementById("mapGrid");
const quizCard = document.getElementById("quizCard");
const rankingCard = document.getElementById("rankingCard");
const quizTitle = document.getElementById("quizTitle");
const quizPrompt = document.getElementById("quizPrompt");
const quizStage = document.getElementById("quizStage");
const quizDiagram = document.getElementById("quizDiagram");
const answers = document.getElementById("answers");
const feedback = document.getElementById("feedback");
const toast = document.getElementById("toast");
const hearts = document.getElementById("hearts");
const scoreValue = document.getElementById("scoreValue");
const problemValue = document.getElementById("problemValue");
const stageName = document.getElementById("stageName");
const questNumber = document.getElementById("questNumber");
const questTitle = document.getElementById("questTitle");
const questText = document.getElementById("questText");
const questBar = document.getElementById("questBar");
const rankingList = document.getElementById("rankingList");

const stages = [
  {
    name: "원의 이름 찾기", map: "이름 찾기 숲", theme: "forest",
    intro: "원의 중심, 반지름, 지름을 찾아요.",
    problems: [
      { title: "모임의 중심", prompt: "원이 한가운데에 찍힌 점을 무엇이라 할까요?", choices: ["반지름", "원의 중심", "지름", "꼭짓점"], answer: "원의 중심", diagram: "center", hint: "원에서 모든 가장자리와 같은 거리인 중심을 찾으세요." },
      { title: "가장자리로 가는 길", prompt: "원의 중심에서 가장자리까지 이은 선분은?", choices: ["모서리", "반지름", "지름", "높이"], answer: "반지름", diagram: "radius", hint: "중심에서 원의 테두리까지 닿아요." },
      { title: "양쪽 끝을 잇기", prompt: "원의 중심을 지나 원의 양쪽을 잇는 선분은?", choices: ["지름", "반지름", "선분", "원주"], answer: "지름", diagram: "diameter", hint: "반지름 두 개의 길이를 합친 선분이에요." }
    ]
  },
  {
    name: "반지름 넓이 숲", map: "반지름 발판 숲", theme: "sky",
    intro: "반지름과 넓이의 관계를 확인해요.",
    problems: [
      { title: "넓이 발판 만들기", prompt: "반지름이 r일 때 넓이를 구하는 식은?", choices: ["r × r", "r × r × 3", "r + r", "r × 2"], answer: "r × r × 3", diagram: "formula", hint: "반지름을 두 번 곱한 다음 3을 곱해요." },
      { title: "작은 원 넓이", prompt: "반지름이 2 cm인 원의 넓이는?", choices: ["6 cm²", "12 cm²", "24 cm²", "36 cm²"], answer: "12 cm²", diagram: "r2", hint: "2 × 2 × 3을 계산하세요." },
      { title: "큰 원 넓이", prompt: "반지름이 5 cm인 원의 넓이는?", choices: ["15 cm²", "30 cm²", "75 cm²", "100 cm²"], answer: "75 cm²", diagram: "r5", hint: "5 × 5 × 3을 계산하세요." }
    ]
  },
  {
    name: "지름 나누기 연못", map: "지름 나누기 연못", theme: "lake",
    intro: "지름을 반으로 나누어 반지름을 찾아요.",
    problems: [
      { title: "지름을 반으로", prompt: "지름이 8 cm일 때 반지름은 몇 cm일까요?", choices: ["2 cm", "4 cm", "8 cm", "16 cm"], answer: "4 cm", diagram: "d8", hint: "지름을 2로 나누면 반지름이에요." },
      { title: "연못 넓이", prompt: "지름이 6 cm인 원의 넓이는?", choices: ["18 cm²", "27 cm²", "36 cm²", "54 cm²"], answer: "27 cm²", diagram: "d6", hint: "반지름은 3 cm이고 3 × 3 × 3입니다." },
      { title: "둥근 밭 넓이", prompt: "지름이 10 m인 원 모양 밭의 넓이는?", choices: ["25 m²", "75 m²", "100 m²", "300 m²"], answer: "75 m²", diagram: "d10", hint: "반지름 5 m를 두 번 곱한 뒤 3을 곱하세요." }
    ]
  },
  {
    name: "생활 속 원 마을", map: "실생활 원 마을", theme: "village",
    intro: "주변의 원 모양 물건 넓이를 구해요.",
    problems: [
      { title: "수달 접시", prompt: "반지름이 4 cm인 접시의 넓이는?", choices: ["12 cm²", "24 cm²", "48 cm²", "64 cm²"], answer: "48 cm²", diagram: "r4", hint: "4 × 4 × 3을 계산하세요." },
      { title: "둥근 피자", prompt: "반지름이 6 cm인 피자의 넓이는?", choices: ["36 cm²", "72 cm²", "108 cm²", "216 cm²"], answer: "108 cm²", diagram: "r6", hint: "6 × 6 × 3을 계산하세요." },
      { title: "원 모양 꽃밭", prompt: "지름이 12 m인 꽃밭의 넓이는?", choices: ["36 m²", "108 m²", "144 m²", "432 m²"], answer: "108 m²", diagram: "d12", hint: "반지름은 6 m이고 6 × 6 × 3입니다." }
    ]
  },
  {
    name: "비교 고개", map: "넓이 비교 고개", theme: "mountain",
    intro: "여러 원의 넓이를 비교하고 맞춰요.",
    problems: [
      { title: "더 넓은 원", prompt: "반지름이 3 cm와 5 cm인 원 중 넓은 원은?", choices: ["반지름 3 cm", "반지름 5 cm", "두 원의 넓이 같음", "알 수 없음"], answer: "반지름 5 cm", diagram: "compare35", hint: "반지름이 클수록 넓이가 훨씬 넓어져요." },
      { title: "넓이 두 배 탐색", prompt: "반지름이 4 cm인 원의 넓이가 48 cm²일 때 반지름이 8 cm인 원의 넓이는?", choices: ["96 cm²", "192 cm²", "256 cm²", "384 cm²"], answer: "192 cm²", diagram: "r8", hint: "8 × 8 × 3을 계산하세요." },
      { title: "두 원 비교", prompt: "반지름이 2 cm인 원과 4 cm인 원의 넓이의 비는?", choices: ["1 : 2", "1 : 4", "2 : 4", "1 : 8"], answer: "1 : 4", diagram: "compare24", hint: "넓이는 반지름의 제곱에 비례합니다." }
    ]
  },
  {
    name: "원정대 정상", map: "넓이 수호 정상", theme: "night",
    intro: "마지막 문제를 모두 해결하고 정상에서 랭킹을 확인하세요.",
    problems: [
      { title: "최종 원예 시험", prompt: "지름이 14 m인 원 모양 연못의 넓이는?", choices: ["147 m²", "196 m²", "294 m²", "588 m²"], answer: "147 m²", diagram: "d14", hint: "반지름은 7 m입니다." },
      { title: "두 원의 차", prompt: "반지름이 5 cm인 원과 3 cm인 원의 넓이 차는?", choices: ["48 cm²", "75 cm²", "27 cm²", "102 cm²"], answer: "48 cm²", diagram: "difference", hint: "75에서 27을 빼어 보세요." },
      { title: "마지막 관문", prompt: "반지름이 9 cm인 원의 넓이는?", choices: ["243 cm²", "162 cm²", "81 cm²", "486 cm²"], answer: "243 cm²", diagram: "r9", hint: "9 × 9 × 3을 계산하세요." }
    ]
  }
];

let started = false;
let quizOpen = false;
let currentStage = 0;
let score = 0;
let health = 5;
let playerName = "수달 친구";
let solved = [new Set(), new Set(), new Set(), new Set(), new Set(), new Set()];
let completedStages = new Set();
let keys = {};
let time = 0;
let player = { x: .08, y: .70, vx: 0, vy: 0, facing: 1, onGround: true };

function resize() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

function rectW() { return canvas.getBoundingClientRect().width; }
function rectH() { return canvas.getBoundingClientRect().height; }

function drawCloud(x, y, s = 1) {
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(x + 18*s, y, 55*s, 24*s);
  ctx.fillRect(x, y+16*s, 92*s, 20*s);
  ctx.fillRect(x+35*s, y-8*s, 38*s, 20*s);
}

function drawPlatform(x, y, w, h = 22) {
  ctx.fillStyle = "#7e5f45";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#66a34d";
  ctx.fillRect(x, y-7, w, 10);
  ctx.fillStyle = "#91bd60";
  ctx.fillRect(x, y-9, w, 5);
  ctx.fillStyle = "#5d4938";
  for (let px = x + 16; px < x + w; px += 35) ctx.fillRect(px, y+8, 7, 14);
}

function drawTree(x, y, s = 1) {
  ctx.fillStyle = "#73513a";
  ctx.fillRect(x-8*s, y-42*s, 16*s, 42*s);
  ctx.fillStyle = "#71a64c";
  ctx.fillRect(x-34*s, y-82*s, 68*s, 48*s);
  ctx.fillStyle = "#91be60";
  ctx.fillRect(x-25*s, y-94*s, 50*s, 34*s);
}

function drawNPC(x, y, i, solvedNow) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = solvedNow ? "#78a84c" : "#df8a4e";
  ctx.fillRect(-24, -48, 48, 48);
  ctx.fillStyle = "#fff3c4";
  ctx.fillRect(-16, -40, 32, 32);
  ctx.fillStyle = "#4a382f";
  ctx.font = "900 16px 'Noto Sans KR'";
  ctx.textAlign = "center";
  ctx.fillText(solvedNow ? "✓" : "?", 0, -18);
  ctx.fillStyle = "#4a382f";
  ctx.fillRect(-21, 0, 42, 8);
  ctx.restore();
}

function drawPlayer(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(player.facing, 1);
  ctx.fillStyle = "#5b4435";
  ctx.fillRect(-13, -28, 26, 28);
  ctx.fillStyle = "#a57954";
  ctx.fillRect(-11, -24, 22, 22);
  ctx.fillStyle = "#b98a64";
  ctx.fillRect(-16, -48, 32, 24);
  ctx.fillStyle = "#4b382e";
  ctx.fillRect(-16, -48, 32, 7);
  ctx.fillRect(-18, -42, 6, 10);
  ctx.fillRect(12, -42, 6, 10);
  ctx.fillStyle = "#f4e1bd";
  ctx.fillRect(-8, -38, 16, 10);
  ctx.fillStyle = "#342920";
  ctx.fillRect(-5, -42, 3, 3);
  ctx.fillRect(4, -42, 3, 3);
  ctx.fillStyle = "#6b5038";
  ctx.fillRect(-10, 0, 8, 7);
  ctx.fillRect(3, 0, 8, 7);
  ctx.restore();
}

function drawGoal(x, y) {
  ctx.fillStyle = "#5f4938";
  ctx.fillRect(x-4, y-92, 8, 92);
  ctx.fillStyle = completedStages.has(currentStage) ? "#7daf54" : "#df7441";
  ctx.fillRect(x+4, y-88, 54, 34);
  ctx.fillStyle = "#fff0a9";
  ctx.fillRect(x+16, y-78, 30, 8);
}

function themeBackground(stage, w, h) {
  const theme = stage.theme;
  if (theme === "night") {
    ctx.fillStyle = "#536b91"; ctx.fillRect(0,0,w,h);
  } else if (theme === "mountain") {
    ctx.fillStyle = "#b9cad0"; ctx.fillRect(0,0,w,h);
  } else if (theme === "lake") {
    ctx.fillStyle = "#77b1c5"; ctx.fillRect(0,0,w,h);
  } else if (theme === "village") {
    ctx.fillStyle = "#b8d5df"; ctx.fillRect(0,0,w,h);
  } else if (theme === "sky") {
    ctx.fillStyle = "#9bcfe2"; ctx.fillRect(0,0,w,h);
  } else {
    ctx.fillStyle = "#a5cde0"; ctx.fillRect(0,0,w,h);
  }
  ctx.fillStyle = theme === "night" ? "#e8d99d" : "#fff8df";
  ctx.fillRect(w*.82,h*.12,42,42);

  drawCloud(w*.12+Math.sin(time*.2)*10,h*.16,1);
  drawCloud(w*.52,h*.20,.75);

  ctx.fillStyle = theme === "mountain" ? "#84968a" : "#78a958";
  ctx.beginPath();
  ctx.moveTo(0,h*.69);
  ctx.quadraticCurveTo(w*.18,h*.56,w*.38,h*.69);
  ctx.quadraticCurveTo(w*.61,h*.82,w*.78,h*.66);
  ctx.quadraticCurveTo(w*.89,h*.58,w,h*.69);
  ctx.lineTo(w,h); ctx.lineTo(0,h); ctx.closePath(); ctx.fill();
  ctx.fillStyle = theme === "lake" ? "#72a9b7" : "#658b42";
  ctx.fillRect(0,h*.76,w,h*.24);
  ctx.fillStyle = "#93b95d";
  ctx.fillRect(0,h*.76,w,7);
}

function npcPositions() {
  return [
    { x: .23, y: .68 },
    { x: .50, y: .68 },
    { x: .74, y: .68 }
  ];
}

function render() {
  const w = rectW();
  const h = rectH();
  time += .016;
  const stage = stages[currentStage];
  themeBackground(stage,w,h);

  drawPlatform(w*.10,h*.82,w*.18);
  drawPlatform(w*.34,h*.72,w*.16);
  drawPlatform(w*.58,h*.82,w*.14);
  drawPlatform(w*.76,h*.68,w*.18);

  drawTree(w*.08,h*.76,.75);
  drawTree(w*.92,h*.76,.8);
  npcPositions().forEach((npc,i) => {
    drawNPC(w*npc.x,h*npc.y,i,solved[currentStage].has(i));
  });
  drawGoal(w*.96,h*.76);

  if (started && !quizOpen) {
    if (keys["a"]) { player.vx = -Math.max(3,w*.004); player.facing=-1; }
    else if (keys["d"]) { player.vx = Math.max(3,w*.004); player.facing=1; }
    else player.vx *= .72;
    if (keys["w"] && player.onGround) {
      player.vy=-13; player.onGround=false;
    }
    player.vy += .65;
    player.x += player.vx/w;
    player.y += player.vy/h;
    if (player.y >= .68) { player.y=.68; player.vy=0; player.onGround=true; }
    player.x=Math.max(.04,Math.min(.96,player.x));
  }
  drawPlayer(w*player.x,h*player.y+10);
  requestAnimationFrame(render);
}
render();

window.addEventListener("keydown", event => {
  const key=event.key.toLowerCase();
  if (["w","a","s","d"," ","f"].includes(key)) event.preventDefault();
  keys[key]=true;
  if ((key==="f" || key===" ") && !quizOpen) checkInteraction();
});
window.addEventListener("keyup", event => { keys[event.key.toLowerCase()]=false; });

function checkInteraction() {
  let nearest=-1, distance=Infinity;
  npcPositions().forEach((npc,i)=>{
    const d=Math.abs(player.x-npc.x);
    if(d<distance){distance=d;nearest=i;}
  });
  if(distance<.07) openProblem(nearest);
  else if(player.x>.91) checkStageComplete();
  else showToast("가까운 문제 동물이나 정상 깃발로 이동하세요!");
}

function openProblem(index) {
  if(solved[currentStage].has(index)) {
    showToast("이미 해결한 문제 동물이에요!");
    return;
  }
  quizOpen=true;
  const problem=stages[currentStage].problems[index];
  quizStage.textContent=`${currentStage+1}단계 · 문제 ${index+1}`;
  quizTitle.textContent=problem.title;
  quizPrompt.textContent=problem.prompt;
  feedback.textContent="";
  quizDiagram.innerHTML=makeDiagram(problem.diagram);
  answers.innerHTML="";
  problem.choices.forEach(choice=>{
    const button=document.createElement("button");
    button.textContent=choice;
    button.addEventListener("click",()=>chooseAnswer(button,choice,problem,index));
    answers.appendChild(button);
  });
  quizCard.classList.remove("hidden");
}

function makeDiagram(type) {
  if(type==="formula") return `<div>반지름 × 반지름 × 3</div>`;
  if(type==="center") return `<div class="circle-diagram"><span class="circle-label">중심</span></div>`;
  if(type==="radius") return `<div class="circle-diagram"><span class="circle-line"></span><span class="circle-label">반지름</span></div>`;
  if(type==="diameter") return `<div class="circle-diagram"><span class="circle-line" style="width:84px;left:4px;top:44px;transform:none"></span><span class="circle-label" style="left:30px;top:55px">지름</span></div>`;
  const match=type.match(/^([rd])(\d+)$/);
  if(match) {
    const label=match[1]==="r"?`반지름 ${match[2]} cm`:`지름 ${match[2]} cm`;
    const line=match[1]==="r"?`<span class="circle-line"></span>`:`<span class="circle-line" style="width:84px;left:4px;top:44px;transform:none"></span>`;
    return `<div class="circle-diagram">${line}<span class="circle-label">${label}</span></div>`;
  }
  if(type==="compare35") return `<div><span style="font-size:34px;color:#df7545">3 cm</span>　vs　<span style="font-size:34px;color:#4d7fa3">5 cm</span></div>`;
  if(type==="compare24") return `<div><span style="font-size:34px;color:#df7545">2 cm</span>　vs　<span style="font-size:34px;color:#4d7fa3">4 cm</span></div>`;
  if(type==="difference") return `<div>원 5 cm − 원 3 cm</div>`;
  return `<div class="circle-diagram"></div>`;
}

function chooseAnswer(button,choice,problem,index) {
  [...answers.children].forEach(item=>item.disabled=true);
  if(choice===problem.answer) {
    button.classList.add("correct");
    solved[currentStage].add(index);
    score += 100 + health*10;
    feedback.textContent="정답! 지혜를 얻었어요.";
    updateHud();
    setTimeout(()=>{
      closeQuiz();
      if(solved[currentStage].size===3) completeStage();
    },850);
  } else {
    button.classList.add("wrong");
    health=Math.max(0,health-1);
    feedback.textContent=`틀렸어요! 체력이 1 깎입니다. 힌트: ${problem.hint}`;
    updateHud();
    if(health===0) {
      setTimeout(gameOver,700);
    } else {
      setTimeout(()=>[...answers.children].forEach(item=>item.disabled=false),650);
    }
  }
}

function completeStage() {
  completedStages.add(currentStage);
  score += 300;
  updateHud();
  showToast(`${currentStage+1}단계 맵을 완주했어요!`);
  if(currentStage===stages.length-1) {
    setTimeout(showRanking,900);
  } else {
    setTimeout(()=>openMapMenu(true),900);
  }
}

function gameOver() {
  closeQuiz();
  showToast("체력이 모두 닳았어요. 이 맵을 처음부터 다시 시작합니다.");
  health=5;
  solved[currentStage]=new Set();
  player={x:.08,y:.68,vx:0,vy:0,facing:1,onGround:true};
  updateHud();
}

function closeQuiz() {
  quizOpen=false;
  quizCard.classList.add("hidden");
}
document.getElementById("closeQuiz").addEventListener("click",closeQuiz);

function updateHud() {
  hearts.textContent="♥".repeat(health)+"♡".repeat(5-health);
  scoreValue.textContent=score;
  const count=solved[currentStage].size;
  problemValue.textContent=`${count}/3`;
  stageName.textContent=`${currentStage+1}. ${stages[currentStage].name}`;
  questNumber.textContent=`STAGE ${currentStage+1}`;
  questTitle.textContent=stages[currentStage].map;
  questText.textContent=stages[currentStage].intro;
  questBar.style.width=`${count/3*100}%`;
}

function openMapMenu(preferNext=false) {
  mapGrid.innerHTML="";
  stages.forEach((stage,i)=>{
    const unlocked=i===0||completedStages.has(i-1)||completedStages.has(i);
    const button=document.createElement("button");
    button.className=`map-card ${i===currentStage?"active ":""}${unlocked?"":"locked"}`;
    button.innerHTML=`<span>MAP ${i+1}</span><strong>${stage.map}</strong><p>${stage.intro}</p><i>${solved[i].size}/3 문제 · ${completedStages.has(i)?"완주":"탐험 중"}</i>`;
    button.disabled=!unlocked;
    button.addEventListener("click",()=>{
      enterStage(i);
      mapMenu.classList.add("hidden");
    });
    mapGrid.appendChild(button);
  });
  mapMenu.classList.remove("hidden");
  if(preferNext) {
    const next=Math.min(currentStage+1,stages.length-1);
    const card=mapGrid.children[next];
    if(card) card.classList.add("active");
  }
}

function enterStage(index) {
  currentStage=index;
  player={x:.08,y:.68,vx:0,vy:0,facing:1,onGround:true};
  quizOpen=false;
  closeQuiz();
  updateHud();
  showToast(`${index+1}단계 · ${stages[index].map}에 도착했습니다.`);
}

document.getElementById("menuButton").addEventListener("click",()=>openMapMenu());
document.getElementById("closeMenu").addEventListener("click",()=>mapMenu.classList.add("hidden"));

document.getElementById("startButton").addEventListener("click",()=>{
  const name=document.getElementById("introName").value.trim();
  playerName=name||"수달 친구";
  document.getElementById("playerName").value=playerName;
  started=true;
  intro.classList.add("hidden");
  updateHud();
  showToast("문제 동물 세 마리를 찾아가세요!");
});

function checkStageComplete() {
  if(solved[currentStage].size===3) {
    completeStage();
  } else {
    showToast(`아직 문제를 ${3-solved[currentStage].size}개 더 풀어야 합니다.`);
  }
}

function showRanking() {
  rankingCard.classList.remove("hidden");
  renderRanking();
}
document.getElementById("closeRanking").addEventListener("click",()=>rankingCard.classList.add("hidden"));

function getRanking() {
  try { return JSON.parse(localStorage.getItem("sudal-circle-ranking")||"[]"); }
  catch { return []; }
}

function renderRanking() {
  const ranking=getRanking().sort((a,b)=>b.score-a.score).slice(0,8);
  rankingList.innerHTML="";
  if(!ranking.length) {
    rankingList.innerHTML=`<div class="rank-row"><span>-</span><strong>아직 등록된 모험가가 없어요</strong><span>0점</span></div>`;
  } else {
    ranking.forEach((row,i)=>{
      const item=document.createElement("div");
      item.className=`rank-row ${i===0?"top":""}`;
      item.innerHTML=`<span>${i+1}위</span><strong>${escapeHTML(row.name)}</strong><span>${row.score}점</span>`;
      rankingList.appendChild(item);
    });
  }
}

function escapeHTML(text) {
  return String(text).replace(/[&<>"']/g,char=>({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[char]));
}

document.getElementById("nameForm").addEventListener("submit",event=>{
  event.preventDefault();
  const name=document.getElementById("playerName").value.trim();
  playerName=name||"수달 친구";
  const ranking=getRanking();
  ranking.push({name:playerName,score});
  localStorage.setItem("sudal-circle-ranking",JSON.stringify(ranking));
  renderRanking();
  showToast("내 점수를 랭킹에 등록했어요!");
});

function showToast(message) {
  toast.textContent=message;
  toast.classList.remove("hidden");
  clearTimeout(showToast.timer);
  showToast.timer=setTimeout(()=>toast.classList.add("hidden"),2200);
}

updateHud();
