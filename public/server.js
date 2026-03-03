const fs = require('fs');
const path = require('path');
const express = require('express');
const { parse } = require('csv-parse/sync');

const PORT = process.env.PORT || 3000;
const THRESHOLD_CAD = 40.0;

const DATA_CSV = path.join(__dirname, 'data', 'cards.csv');
const IMAGES_DIR = path.join(__dirname, 'public', 'images');

function shuffle(arr){
  for(let i=arr.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function slugFromUrl(url){
  try{
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    return parts[parts.length - 1] || null;
  }catch{
    const parts = String(url).split('/').filter(Boolean);
    return parts[parts.length - 1] || null;
  }
}

function parseMoney(val){
  if(val == null) return null;
  const s = String(val).replace(/[^0-9.\-]/g,'');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function buildImageIndex(){
  const bySlug = new Map();   // slug(base name) -> /images/file.ext
  const byFile = new Map();   // full filename -> /images/file.ext

  if(!fs.existsSync(IMAGES_DIR)){
    return { bySlug, byFile };
  }

  const files = fs.readdirSync(IMAGES_DIR);
  for(const f of files){
    const ext = path.extname(f).toLowerCase();
    if(!['.jpg','.jpeg','.png','.webp'].includes(ext)) continue;

    const base = path.basename(f, ext);
    const publicPath = `/images/${f}`;

    // First wins for slug map
    if(!bySlug.has(base)) bySlug.set(base, publicPath);

    // Always index by filename
    byFile.set(f.toLowerCase(), publicPath);
  }

  return { bySlug, byFile };
}

function loadCards(){
  const csv = fs.readFileSync(DATA_CSV, 'utf8');
  const rows = parse(csv, { columns: true, skip_empty_lines: true });

  const cards = [];
  for(const r of rows){
    const url = r.Name;
    const slug = slugFromUrl(url);
    const cad = parseMoney(r.CAD);
    if(!slug || cad == null) continue;

    const imageFileRaw = r.ImageFile || r.imageFile || r.image_file || null;
    const imageFile = imageFileRaw ? path.basename(String(imageFileRaw)).trim() : null;

    cards.push({
      id: slug,
      slug,
      cad,
      url,
      imageFile, // optional
    });
  }

  if(cards.length < 2){
    throw new Error('Not enough cards loaded from CSV. Need at least 2 with valid CAD values.');
  }

  return cards;
}

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

let imageIndex = buildImageIndex();
let cardPool = loadCards();

// In-memory sessions
const sessions = new Map();

function makeSid(){
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
}

function publicCard(card){
  let imageUrl = null;

  if(card.imageFile){
    imageUrl = imageIndex.byFile.get(card.imageFile.toLowerCase()) || null;
  }
  if(!imageUrl){
    imageUrl = imageIndex.bySlug.get(card.slug) || null;
  }
  if(!imageUrl){
    imageUrl = '/assets/card-back.svg';
  }

  return { id: card.id, imageUrl };
}

function sessionState(session){
  const current = session.deck[session.index] || null;
  const previous = session.previous || null;

  const roundType = previous ? 'compare' : 'threshold';
  const roundNumber = session.streak + 1; // first guess is round 1

  return {
    sid: session.sid,
    streak: session.streak,
    status: session.status,
    reason: session.reason,
    roundType,
    roundNumber,
    remaining: Math.max(0, session.deck.length - (session.index + 1)),
    currentCard: current ? publicCard(current) : null,
    previousCard: previous ? publicCard(previous) : null,
  };
}

function endSession(session, reason){
  session.status = 'over';
  session.reason = reason;
  return sessionState(session);
}

app.post('/api/start', (req, res) => {
  // Refresh images each new game so you can drop images in without restarting.
  imageIndex = buildImageIndex();

  const deck = shuffle([...cardPool]);
  const sid = makeSid();
  const session = {
    sid,
    deck,
    index: 0,
    previous: null,
    streak: 0,
    status: 'active',
    reason: null,
  };
  sessions.set(sid, session);

  res.json(sessionState(session));
});

app.post('/api/guess', (req, res) => {
  const { sid, guess } = req.body || {};
  const session = sessions.get(sid);

  if(!session){
    return res.status(400).json({ status:'over', streak:0, reason:'invalid_session' });
  }
  if(session.status !== 'active'){
    return res.json(sessionState(session));
  }

  const current = session.deck[session.index];
  if(!current){
    return res.json(endSession(session, 'deck_complete'));
  }

  let correct = false;
  let reasonIfLose = 'wrong';

  if(!session.previous){
    // Round 1: compare current vs threshold
    if(current.cad === THRESHOLD_CAD){
      correct = false;
      reasonIfLose = 'tie';
    }else if(guess === 'more'){
      correct = current.cad > THRESHOLD_CAD;
    }else if(guess === 'less'){
      correct = current.cad < THRESHOLD_CAD;
    }
  }else{
    // Round 2+: compare current vs previous
    const prev = session.previous;
    if(current.cad === prev.cad){
      correct = false;
      reasonIfLose = 'tie';
    }else if(guess === 'more'){
      correct = current.cad > prev.cad;
    }else if(guess === 'less'){
      correct = current.cad < prev.cad;
    }
  }

  if(!correct){
    const st = endSession(session, reasonIfLose);
    return res.json({ ...st, correct:false });
  }

  // Correct: increment streak and advance
  session.streak += 1;

  // Move current to previous
  session.previous = current;

  // Advance to next card
  session.index += 1;

  if(session.index >= session.deck.length){
    const st = endSession(session, 'deck_complete');
    return res.json({ ...st, correct:true });
  }

  const st = sessionState(session);
  return res.json({ ...st, correct:true });
});

app.post('/api/timeout', (req, res) => {
  const { sid } = req.body || {};
  const session = sessions.get(sid);
  if(!session){
    return res.status(400).json({ status:'over', streak:0, reason:'invalid_session' });
  }
  if(session.status !== 'active'){
    return res.json(sessionState(session));
  }
  const st = endSession(session, 'timeout');
  return res.json({ ...st, correct:false });
});

app.get('/api/info', (req, res) => {
  res.json({
    cards_loaded: cardPool.length,
    threshold_cad: THRESHOLD_CAD,
    images_found_by_slug: imageIndex.bySlug.size,
    images_found_by_filename: imageIndex.byFile.size,
  });
});

app.listen(PORT, () => {
  console.log(`Pokemon Hi-Lo running at http://localhost:${PORT}`);
  console.log(`Cards loaded: ${cardPool.length}`);
  console.log(`Images found: ${imageIndex.bySlug.size} (slug index), ${imageIndex.byFile.size} (filename index)`);
});
