
/* ===== Utilities ===== */
const $ = (sel, ctx=document) => ctx.querySelector(sel);
const $$ = (sel, ctx=document) => Array.from(ctx.querySelectorAll(sel));

function pad(n){ return n<10 ? "0"+n : ""+n }

function fmtCount(diffMs){
  const s = Math.floor(diffMs/1000);
  const years = Math.floor(s/(365*24*3600));
  const daysR = s - years*365*24*3600;
  const months = Math.floor(daysR/(30*24*3600));
  const days = Math.floor((daysR - months*30*24*3600)/(24*3600));
  const hours = Math.floor((s % (24*3600)) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  let parts = [];
  if(years) parts.push(`${years} year${years>1?'s':''}`);
  if(months) parts.push(`${months} month${months>1?'s':''}`);
  if(days) parts.push(`${days} day${days>1?'s':''}`);
  parts.push(`${pad(hours)}h:${pad(mins)}m:${pad(secs)}s`);
  return parts.join(" • ");
}

function niceDate(d){
  return d.toLocaleDateString(undefined, {weekday:'long', year:'numeric', month:'long', day:'numeric'});
}

/* Seeded PRNG (xorshift32) for reproducible daily content */
function xorshift32(seed){
  let x = seed || 2463534242;
  return function(){
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17; x >>>= 0;
    x ^= x << 5;  x >>>= 0;
    return (x >>> 0) / 4294967296;
  }
}
function seededChoice(arr, rnd){ return arr[Math.floor(rnd()*arr.length)] }

/* ===== Lock Screen ===== */
const PASSCODE = window.KULSUM.PASSCODE;
const lock = $("#lock");
const app = $("#app");
const dots = $("#dots");
const keypad = $(".keypad", lock);
const lockTime = $("#lockTime");
const lockDate = $("#lockDate");

let code = "";

function updateDots(){
  const spans = $$("#dots span");
  spans.forEach((s, i)=> s.classList.toggle("filled", i < code.length));
}
function tickLockClock(){
  const now = new Date();
  lockTime.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  lockDate.textContent = now.toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric' });
}
setInterval(tickLockClock, 1000); tickLockClock();

keypad.addEventListener("click", (e)=>{
  const btn = e.target.closest("button");
  if(!btn) return;
  const digit = btn.getAttribute("data-digit");
  const action = btn.getAttribute("data-action");
  if(digit){
    if(code.length<6){ code += digit; updateDots(); }
    if(code.length===6){
      if(code===PASSCODE){
        unlock();
      }else{
        dots.classList.add("shake");
        setTimeout(()=> dots.classList.remove("shake"), 500);
        code=""; updateDots();
      }
    }
  } else if(action==="clear"){
    code=""; updateDots();
  } else if(action==="delete"){
    code = code.slice(0,-1); updateDots();
  }
});

function unlock(){
  // Play music
  const audio = $("#bgm");
  audio.volume = 0.7;
  audio.play().catch(()=>{}); // silently ignore if blocked
  // Animate away lock
  lock.style.transition = "opacity .6s ease, transform .6s ease";
  lock.style.opacity = "0";
  lock.style.transform = "scale(1.04) translateY(-10px)";
  setTimeout(()=>{
    lock.classList.add("hidden");
    app.classList.remove("hidden");
    initApp();
  }, 620);
}

/* ===== Main App ===== */
function initApp(){
  // Theme
  const today = new Date();
  const themeIndex = today.getFullYear() + today.getMonth() + today.getDate();
  const theme = window.KULSUM.THEMES[themeIndex % window.KULSUM.THEMES.length];
  document.body.classList.add(theme);
  $("#year").textContent = today.getFullYear();

  // Countup since START
  const start = new Date(window.KULSUM.START_DATE_ISO);
  function tick(){
    const diff = Date.now() - start.getTime();
    $("#countup").textContent = fmtCount(diff);
  }
  setInterval(tick, 1000); tick();

  // Nicknames marquee
  const names = window.KULSUM.NICKNAMES.join("   •   ");
  const scroller = $("#nickScroller");
  scroller.textContent = names + "   •   " + names;
  scroller.setAttribute("data-text", scroller.textContent);

  // Daily poem + quote
  renderDaily();
  // Midnight refresh
  scheduleMidnight(()=> location.reload());
  
  // Buttons
  $("#themeToggle").addEventListener("click", ()=>{
    const classes = window.KULSUM.THEMES;
    const idx = classes.findIndex(c => document.body.classList.contains(c));
    document.body.classList.remove(classes[idx]);
    document.body.classList.add(classes[(idx+1)%classes.length]);
  });
  $("#muteToggle").addEventListener("click", ()=>{
    const a = $("#bgm");
    a.muted = !a.muted;
  });

  // 3D tilt interaction
  $$(".tilt").forEach(el=>{
    el.addEventListener("mousemove", (e)=>{
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width/2))/r.width;
      const dy = (e.clientY - (r.top + r.height/2))/r.height;
      el.style.transform = `perspective(800px) rotateX(${dy*-8}deg) rotateY(${dx*8}deg) translateZ(6px)`;
    });
    el.addEventListener("mouseleave", ()=>{
      el.style.transform = "";
    });
  });
}

function scheduleMidnight(cb){
  const now = new Date();
  const next = new Date(now);
  next.setHours(24,0,0,0);
  setTimeout(cb, next - now + 1000);
}

async function renderDaily(){
  const today = new Date();
  const dayKey = today.toISOString().slice(0,10); // YYYY-MM-DD
  const seed = parseInt(dayKey.replace(/-/g,""), 10);
  const rnd = xorshift32(seed);

  // Choose nickname-of-the-day for the footer
  const nick = seededChoice(window.KULSUM.NICKNAMES, rnd);
  $("#nicknameTag").textContent = `Today you are my “${nick}”.`;
  $("#poemDate").textContent = niceDate(today);

  // Style tag
  const styles = ["Ghazal", "Free Verse", "Qasida", "Nazm", "Rubāʿī"];
  const style = seededChoice(styles, rnd);
  $("#styleTag").textContent = style;

  // Compose poem procedurally to ensure uniqueness per date
  const poem = composePoem(style, nick, rnd);
  typeLines($("#poem"), poem.lines, 28, 220);

  // Load quotes.json and pick one deterministically
  try{
    const q = await fetch("data/quotes.json").then(r=>r.json());
    const qPick = q[Math.floor(rnd()*q.length)];
    $("#quote .quote-text").textContent = qPick.text;
    $("#quote .quote-author").textContent = qPick.author ? qPick.author : "—";
  }catch(e){
    $("#quote .quote-text").textContent = "Every day with you rewrites the meaning of beauty.";
    $("#quote .quote-author").textContent = "";
  }
}

function composePoem(style, nickname, rnd){
  const openings = [
    "O Kulsum,","Beloved,","My moon,","Light of my nights,","My quiet star,"
  ];
  const images = [
    "your beauty is a garden at midnight, where roses open only for the moon.",
    "your smile folds the night into silk.",
    "your eyes carry the hush of jasmine after rain.",
    "your hair is a river of velvet shadows.",
    "your grace is the patience of desert sands."
  ];
  const coupletsA = [
    "When you breathe, the air becomes perfume;",
    "One glance and my heart forgets its own name;",
    "Your footsteps teach the earth to bloom;",
    "The sky borrows colour from your laughter;",
    "In your palm, time slows to listen;"
  ];
  const coupletsB = [
    "the night itself leans closer to listen.",
    "longing falls quiet and learns to pray.",
    "every silence turns to music.",
    "and even stars grow shy.",
    "and every road becomes a ribbon home."
  ];
  const vows = [
    `I call you ${nickname}, and the world softens.`,
    `Say “${nickname}”, and watch the morning kneel.`,
    `Be my ${nickname} and I will be your faithful sky.`,
    `To you, ${nickname}, I bring a crown of ordinary days turned gold.`
  ];
  const endings = [
    "If poets of old had seen you, they would have set down their pens.",
    "Beauty, in your presence, remembers its first meaning.",
    "Even the moon envies the script your lashes write.",
    "Between heartbeats, I find the home you made of me.",
    "I gather your name and wear it like light."
  ];

  // Build lines depending on style
  let lines = [];
  if(style === "Ghazal"){
    lines.push(seededChoice(openings, rnd) + " " + seededChoice(images, rnd));
    for(let i=0;i<3;i++){
      lines.push(seededChoice(coupletsA, rnd) + " " + seededChoice(coupletsB, rnd));
    }
    lines.push(seededChoice(vows, rnd));
    lines.push(seededChoice(endings, rnd));
  } else if(style === "Qasida"){
    lines.push(seededChoice(openings, rnd) + " hear how the dunes keep your secret.");
    lines.push("Camels of starlight kneel where your shadow passes.");
    lines.push(seededChoice(coupletsA, rnd) + " " + seededChoice(coupletsB, rnd));
    lines.push(seededChoice(vows, rnd));
    lines.push(seededChoice(endings, rnd));
  } else if(style === "Nazm"){
    lines.push("Because of you, the hours learn mercy.");
    lines.push("Because of you, the map of me finds north.");
    lines.push(seededChoice(images, rnd));
    lines.push(seededChoice(vows, rnd));
  } else if(style === "Rubāʿī"){
    lines.push(seededChoice(images, rnd));
    lines.push(seededChoice(coupletsA, rnd) + " " + seededChoice(coupletsB, rnd));
    lines.push(seededChoice(vows, rnd));
    lines.push(seededChoice(endings, rnd));
  } else { // Free Verse
    lines.push(seededChoice(openings, rnd) + " " + seededChoice(images, rnd));
    for(let i=0;i<2;i++){ lines.push(seededChoice(coupletsA, rnd) + " " + seededChoice(coupletsB, rnd)); }
    lines.push(seededChoice(vows, rnd));
  }

  return { lines };
}

function typeLines(container, lines, charDelay=24, lineDelay=180){
  container.innerHTML = "";
  let i = 0;
  function typeNext(){
    if(i>=lines.length) return;
    const line = document.createElement("div");
    line.className = "line";
    container.appendChild(line);
    typeWriter(line, lines[i], charDelay, ()=>{
      i++; setTimeout(typeNext, lineDelay);
    });
  }
  typeNext();
}

function typeWriter(el, text, delay, cb){
  let i=0;
  function tick(){
    el.textContent = text.slice(0, i++);
    if(i<=text.length){ setTimeout(tick, delay); }
    else { cb && cb(); }
  }
  tick();
}

/* ===== On load: keep lock visible ===== */
document.addEventListener("DOMContentLoaded", ()=>{
  // Accessibility: focus first keypad button
  setTimeout(()=>{ const first = $(".keypad button"); first && first.focus(); }, 300);
});
