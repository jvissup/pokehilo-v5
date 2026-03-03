const TIMER_SECONDS = 8.0;

let sid = null;
let timer = null;
let timeLeft = TIMER_SECONDS;
let gameActive = false;

const els = {
  currentImg: document.getElementById('currentImg'),
  previousImg: document.getElementById('previousImg'),
  prompt: document.getElementById('prompt'),
  subprompt: document.getElementById('subprompt'),
  btnStart: document.getElementById('btnStart'),
  btnMore: document.getElementById('btnMore'),
  btnLess: document.getElementById('btnLess'),
  timerBadge: document.getElementById('timerBadge'),
  streakBadge: document.getElementById('streakBadge'),
  roundChip: document.getElementById('roundChip'),
  remainingChip: document.getElementById('remainingChip'),
  statusLine: document.getElementById('statusLine'),
  toast: document.getElementById('toast'),
  overlay: document.getElementById('overlay'),
  overTitle: document.getElementById('overTitle'),
  overBody: document.getElementById('overBody'),
  btnRestart: document.getElementById('btnRestart'),
};

function setToast(msg, kind){
  if(!msg){
    els.toast.style.display='none';
    els.toast.className='toast';
    els.toast.textContent='';
    return;
  }
  els.toast.style.display='block';
  els.toast.className = 'toast' + (kind ? ' ' + kind : '');
  els.toast.textContent = msg;
}

function setButtonsEnabled(enabled){
  els.btnMore.disabled = !enabled;
  els.btnLess.disabled = !enabled;
}

function setStartEnabled(enabled){
  els.btnStart.disabled = !enabled;
}

function showOverlay(show, title, body){
  els.overlay.style.display = show ? 'flex' : 'none';
  if(title) els.overTitle.textContent = title;
  if(body) els.overBody.textContent = body;
}

function updateHeader(streak){
  els.streakBadge.textContent = `🔥 Streak: ${streak}`;
}

function updateTimerBadge(){
  els.timerBadge.textContent = `⏱️ ${timeLeft.toFixed(1)}s`;
}

function resetTimer(){
  clearInterval(timer);
  timeLeft = TIMER_SECONDS;
  updateTimerBadge();
  timer = setInterval(()=>{
    timeLeft = Math.max(0, Math.round((timeLeft - 0.1)*10)/10);
    updateTimerBadge();
    if(timeLeft <= 0){
      clearInterval(timer);
      if(gameActive){
        // Treat as loss
        onTimeout();
      }
    }
  }, 100);
}

async function onTimeout(){
  try{
    setButtonsEnabled(false);
    els.statusLine.textContent = 'Time ran out.';
    const res = await fetch('/api/timeout', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ sid })
    });
    const data = await res.json();
    endGameUI(data);
  }catch(e){
    console.error(e);
    endGameUI({ streak: 0, reason: 'timeout' });
  }
}

function setImages(state){
  // Server returns image URLs (or placeholder)
  els.currentImg.src = state.currentCard?.imageUrl || '/assets/card-back.svg';
  els.previousImg.src = state.previousCard?.imageUrl || '/assets/card-back.svg';
}

function setPrompt(state){
  if(state.roundType === 'threshold'){
    els.prompt.textContent = 'Is this card more or less than $40 CAD?';
  }else{
    els.prompt.textContent = 'Is this card more or less expensive than the previous card?';
  }
}

function setChips(state){
  els.roundChip.textContent = `Round: ${state.roundNumber ?? '—'}`;
  els.remainingChip.textContent = `Remaining: ${state.remaining ?? '—'}`;
}

async function startGame(){
  setToast('', '');
  els.statusLine.textContent = '';
  showOverlay(false);
  setStartEnabled(false);

  const res = await fetch('/api/start', { method:'POST' });
  const data = await res.json();

  sid = data.sid;
  gameActive = true;

  setImages(data);
  setPrompt(data);
  setChips(data);
  updateHeader(data.streak);

  setButtonsEnabled(true);
  resetTimer();
}

async function sendGuess(guess){
  if(!gameActive) return;
  setButtonsEnabled(false);
  setToast('', '');
  els.statusLine.textContent = '';

  clearInterval(timer);

  const res = await fetch('/api/guess', {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ sid, guess })
  });
  const data = await res.json();

  if(data.correct){
    setToast('✅ Correct', 'good');
  }else{
    setToast('❌ Wrong', 'bad');
  }

  if(data.status === 'over'){
    endGameUI(data);
    return;
  }

  // Continue
  setImages(data);
  setPrompt(data);
  setChips(data);
  updateHeader(data.streak);

  // Reset timer when the next card is shown
  gameActive = true;
  setButtonsEnabled(true);
  resetTimer();
}

function endGameUI(data){
  gameActive = false;
  clearInterval(timer);
  updateTimerBadge();
  setButtonsEnabled(false);
  setStartEnabled(true);

  const reason = data.reason || 'lost';
  const streak = data.streak ?? 0;

  let msg = `You got ${streak} right in a row.`;
  if(reason === 'timeout') msg = `Time! You got ${streak} right in a row.`;
  if(reason === 'tie') msg = `Tie counts as a loss. You got ${streak} right in a row.`;
  if(reason === 'deck_complete') msg = `Deck complete! You got ${streak} right in a row.`;

  showOverlay(true, 'Game over', msg);
}

els.btnStart.addEventListener('click', startGame);
els.btnRestart.addEventListener('click', startGame);

els.btnMore.addEventListener('click', ()=>sendGuess('more'));
els.btnLess.addEventListener('click', ()=>sendGuess('less'));

document.addEventListener('keydown', (e)=>{
  if(e.key === 'Enter' && !gameActive){
    startGame();
  }
  if(!gameActive) return;
  if(e.key.toLowerCase() === 'h'){ // higher
    sendGuess('more');
  }
  if(e.key.toLowerCase() === 'l'){ // lower
    sendGuess('less');
  }
});

// Initialize placeholders
els.currentImg.src = '/assets/card-back.svg';
els.previousImg.src = '/assets/card-back.svg';
updateTimerBadge();
updateHeader(0);
