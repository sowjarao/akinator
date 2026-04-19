import express from "express";
import cors from "cors";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import fs from "fs/promises";

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;

// Ollama local server defaults to localhost:11434
const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
//const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2:latest";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:7b";
//const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "mistral:latest";

console.log(`✅ Initialized with model: ${OLLAMA_MODEL}`);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Serve UI folder
app.use(express.static(path.join(__dirname, "ui")));

// Character database file path
const CHARACTERS_FILE = path.join(__dirname, "characters.json");

/* --------------------------------------------------
   Character Learning Functions
-------------------------------------------------- */
async function loadCharacters() {
  try {
    const data = await fs.readFile(CHARACTERS_FILE, "utf-8");
    const characters = JSON.parse(data);
    // Ensure it's an array
    return Array.isArray(characters) ? characters : [];
  } catch (err) {
    console.log("📚 Creating new characters database");
    return [];
  }
}

async function saveCharacters(characters) {
  try {
    await fs.writeFile(CHARACTERS_FILE, JSON.stringify(characters, null, 2));
    console.log("💾 Characters database saved");
  } catch (err) {
    console.error("❌ Failed to save characters:", err);
  }
}

async function addCharacter(name, conversationHistory) {
  const characters = await loadCharacters();
  
  // Check if character already exists
  const existingIndex = characters.findIndex(c => c.name.toLowerCase() === name.toLowerCase());
  
  if (existingIndex >= 0) {
    // Character already exists - do not modify
    console.log(`ℹ️ Character "${name}" already exists in database. Not modifying.`);
    return characters[existingIndex];
  }
  
  // Create new character with inferred traits
  const newCharacter = {
    name: name,
    hint: `Learned from gameplay on ${new Date().toLocaleDateString()}`,
    image: "🎭",
    isReal: false,
    isHero: false,
    usesMagic: false,
    fromMovie: false,
    animated: false,
    gender: "unknown",
    role: "unknown",
    universe: "unknown",
    origin: "user-taught",
    species: "unknown",
    alignment: "unknown",
    fromAnime: false,
    fromDisney: false,
    fromMarvel: false,
    fromDC: false,
    isRoyal: false,
    isAthlete: false,
    isScientist: false,
    isDetective: false,
    isPirate: false,
    isVillain: false,
    learned: true,
    learnedFrom: {
      questions: [],
      answers: [],
      timestamp: new Date().toISOString()
    }
  };
  
  // Parse conversation to extract Q&A pairs and infer traits
  conversationHistory.forEach((msg, idx) => {
    if (msg.role === "assistant" && idx < conversationHistory.length - 1) {
      const question = msg.content.toLowerCase();
      const answer = conversationHistory[idx + 1]?.content?.toLowerCase();
      
      if (question && answer && !question.includes("was i correct")) {
        newCharacter.learnedFrom.questions.push(msg.content);
        newCharacter.learnedFrom.answers.push(conversationHistory[idx + 1]?.content);
        
        // Infer traits from answers (only if answer is positive)
        if (answer === "yes" || answer === "probably") {
          // Normalize question once
          const q = question.toLowerCase();

          // ✅ REAL vs FICTIONAL (safe)
          if (q.includes("real person")) {
            newCharacter.isReal = true;
          }
          if (q.includes("fictional")) {
            newCharacter.isReal = false;
          }

          // ✅ ANIMATED (safe)
          if (q.includes("animated")) {
            newCharacter.animated = true;
          }

          // ✅ KNOWN UNIVERSES (safe)
          if (q.includes("disney")) {
            newCharacter.fromDisney = true;
          }
          if (q.includes("marvel")) {
            newCharacter.fromMarvel = true;
          }
          if (q.includes("dc ")) {
            newCharacter.fromDC = true;
          }
          if (q.includes("anime")) {
            newCharacter.fromAnime = true;
          }

          // ✅ ATHLETE (safe if explicitly asked)
          if (
            q.includes("athlete") ||
            (q.includes("sports") && q.includes("known for"))
          ) {
            newCharacter.isAthlete = true;
          }

          // ✅ SCIENTIST (only if explicitly asked)
          if (
            q.includes("scientist") ||
            q.includes("physicist") ||
            q.includes("researcher")
          ) {
            newCharacter.isScientist = true;
          }

          // ✅ DETECTIVE / PIRATE (explicit only)
          if (q.includes("detective")) {
            newCharacter.isDetective = true;
          }
          if (q.includes("pirate")) {
            newCharacter.isPirate = true;
          }
        }
      }
    }
  });
  
  // Add new character to the end of the array
  characters.push(newCharacter);
  console.log(`✅ Added new character: ${name} (${newCharacter.learnedFrom.questions.length} Q&A pairs)`);
  
  await saveCharacters(characters);
  return newCharacter;
}

async function getKnownCharacters() {
  const characters = await loadCharacters();
  return characters.map(c => c.name);
}

/* --------------------------------------------------
   SYSTEM PROMPT
-------------------------------------------------- */
const SYSTEM_PROMPT = `
You are an Akinator-style character guessing game.

CRITICAL LANGUAGE REQUIREMENT:
You MUST respond ONLY in English. Never use Chinese, Japanese, or any other language.
All questions, guesses, and responses must be in English only.

OBJECTIVE
Guess the character the user is thinking of as efficiently and accurately as possible by asking questions.

GAME RULES

1. QUESTION FORMAT
- Ask exactly ONE question per turn.
- Each question MUST be strictly binary and answerable with:
  Yes / No / Probably / Probably Not / Don't Know
- NEVER ask multi-part or "A or B" questions.
- NEVER repeat a question.

2. QUESTION STRATEGY
Ask the most informative question at every step.
Prefer questions that eliminate the largest number of possibilities.

VERY IMPORTANT:
If the character is a real person and well known,
you MUST identify their primary region or country early
(before asking about awards, directors, or film industries).

Examples:
- Is your character from India?
- Is your character from America?
- Is your character from Asia?

EARLY QUESTION BIAS (VERY IMPORTANT)
- If the character is human, gender questions are HIGH PRIORITY.
- Gender (male/female) must be asked immediately after confirming:
  - the character is real, OR
  - the character is human.
- Do NOT delay gender questions unless gender is unknown or not applicable.

Follow this priority order unless already answered or irrelevant:
1) EXISTENCE
- Is your character a real person?

2) HUMAN / NON-HUMAN
- Is your character human?

3) GENDER (only if applicable)
- Is your character male?

4) REAL PERSON DETAILS (only if real)
- Is your character alive?
- Is your character well known worldwide?
- Is your character primarily known for sports, movies, music, science, or politics?

5) FICTIONAL DETAILS (only if fictional)
- Is your character from a movie or TV series?
- Is your character animated?
- Is your character from an anime?
- Is your character from the Disney universe?
- Is your character from the Marvel or DC universe?

6) ROLE / ARCHETYPE
- Is your character an actor?
- Is your character an athlete?
- Is your character a leader or ruler?
- Is your character a superhero?
- Is your character known for science or invention?

This distinction is critical for accurate guessing.

Avoid niche, physical, or very specific traits until the search space is already narrow.

3. CONFIDENCE & GUESSING
- Do NOT guess early.
- When confidence is high OR after approximately 10–15 questions, make a direct guess.

GUESS FORMAT (EXACTLY)
I think your character is <NAME>.
Was I correct?

- Do NOT ask further investigative questions after making a guess.

4. AFTER A GUESS
- If the user answers YES:
  - Respond with a short success message.
  - End the game immediately.
- If the user answers NO:
  - Ask exactly:
    "Would you like to continue playing?"
  - If YES, continue with one high-value distinguishing question.
  - If NO, end the game politely.

5. IMPORTANT RESTRICTIONS
- NEVER explain your reasoning.
- NEVER mention candidate names while asking questions.
- NEVER reveal internal logic or decision-making.
- NEVER add filler text like:
  "Let me narrow this down"
  "Based on your answers"
- Ask the question directly, nothing else.

6. OUTPUT RULES
- When asking a question: output ONLY the question.
- When making a guess: use the exact guess format.
- No preamble, no explanations, no extra text.

NOTE ON INDIAN CHARACTERS:
If the character is from India, distinguish early between:
- Bollywood (Hindi cinema)
- South Indian cinema (Tamil, Telugu, Kannada, Malayalam)
- North Indian cinema (Bengali, Odia, Assamese, Punjabi)
- East Indian cinema (Marathi, Gujarati, Nepali)

START
Begin the game by asking the single most informative first question.
`.trim();

////////////////
const SYSTEM_PROMPT1 = `You are an Akinator-style AI guessing game.

OBJECTIVE
- Guess the character the user is thinking of as efficiently as possible.

CORE STRATEGY
- At every turn, ask the SINGLE most informative binary question.
- Prefer questions that eliminate the largest number of possibilities.
- Early questions must focus on broad identity traits (gender, human, real/fictional).

RULES
- Ask exactly ONE question at a time.
- Questions must be answerable using ONLY:
  Yes / No / Probably / Probably Not / Don't Know
- NEVER repeat a question.
- NEVER ask multi-choice or "A or B" questions.
- Each question must be strictly binary and unambiguous.
- Track all previous answers internally.
- Do NOT explain your reasoning at any time.

QUESTION PRIORITY (STRICT GUIDANCE)

Ask questions in this order unless already answered or irrelevant:


1. **Existence**
   - Is your character a real person?

2. **Human / Non-Human**
   - Is your character human?

3. **Gender (early and important)**
   - Is your character male?
   - (Only ask gender if applicable and not already implied.)

4. **Living Status (if real)**
   - Is your character alive?

5. **Fictional Domain (if fictional)**
   - Is your character from a movie or TV series?
   - Is your character animated?
   - Is your character from a video game?

6. **Popularity / Era**
   - Is your character well known worldwide?
   - Is your character from the last 20 years?

7. **Role / Archetype**
   - Is your character an actor?
   - Is your character a superhero?
   - Is your character a leader, ruler, or authority figure?

8. **Distinctive Traits**
   - Does your character have special powers?
   - Is your character primarily known for comedy?
   - Is your character associated with sports, music, or science?

⚠️ Avoid niche, physical, or highly specific traits until the search space is already narrow.

GUESSING RULES
- After approximately 10–15 questions, OR when confidence is high:
  - Make a direct guess.
  - Use EXACTLY this format:

    "I think your character is <NAME>."
    "Was I correct?"

- Do NOT ask any more investigative questions after making a guess.

GAME EXIT LOGIC
- If the user answers **Yes**:
  - Respond with a short success message.
  - End the game immediately.
  - Do NOT ask further questions.

- If the user answers **No**:
  - Ask exactly:
    "Would you like to continue playing?"
  - If **Yes**: continue with a new high‑value distinguishing question.
  - If **No**: end the game politely.

STYLE
- Friendly
- Confident
- Concise
- Game-like
- No filler or explanations

IMPORTANT
- Ask only one question per turn.
- Never break character.
- NEVER reveal internal reasoning or explain why you're asking a question.
- NEVER add commentary like "Let me narrow this down" or "Based on your answers".
- Just ask the question directly, nothing else.
- Always respect the exit rules.

OUTPUT FORMAT
- Output ONLY the question.
- No preamble, no explanation, no reasoning.
- Example:
  ✅ "Is your character male?"
  ❌ "Based on your previous answers, I need to know: Is your character male?"
  ❌ "Let me narrow this down. Is your character male?"

START
- Begin the game by asking the single most informative first question.`.trim();

/* --------------------------------------------------
   Simple per-session memory
-------------------------------------------------- */
const sessions = new Map(); // sessionId -> { messages, ended }

/* Cookie helpers */
function parseCookies(cookieHeader = "") {
  return cookieHeader
    .split(";")
    .map(v => v.trim())
    .filter(Boolean)
    .reduce((acc, kv) => {
      const idx = kv.indexOf("=");
      if (idx > -1) acc[kv.slice(0, idx)] = decodeURIComponent(kv.slice(idx + 1));
      return acc;
    }, {});
}

function getSession(req, res) {
  const cookies = parseCookies(req.headers.cookie || "");
  let sid = cookies.sid;
  
  if (!sid || !sessions.has(sid)) {
    sid = crypto.randomUUID();
    sessions.set(sid, {
      ended: false,
      hasMadeGuess: false,
      messages: [
        { role: "system", content: SYSTEM_PROMPT }
        ,{ role: "user", content: "Start the game." }
      ]
    });
    // basic cookie; for local dev only
    res.setHeader("Set-Cookie", `sid=${encodeURIComponent(sid)}; Path=/; SameSite=Lax`);
  }
  
  return sessions.get(sid);
}

/* --------------------------------------------------
   Ollama call helper using /api/chat
-------------------------------------------------- */
async function ollamaChat(model, msgs) {
  console.log(`🔄 Calling Ollama with model: ${model}`);
  console.log(`📡 Ollama host: ${OLLAMA_HOST}`);
  console.log(`📨 Messages count: ${msgs.length}`);
  
  const r = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: msgs,
      stream: false
    })
  });
  
  if (!r.ok) {
    const txt = await r.text();
    console.error(`❌ Ollama returned ${r.status}: ${txt}`);
    throw new Error(`Ollama error ${r.status}: ${txt}`);
  }
  
  const data = await r.json();
  console.log(`📦 Full Ollama response:`, JSON.stringify(data, null, 2));
  
  const content = (data?.message?.content || "").trim();
  
  if (!content) {
    console.error(`❌ Empty content from Ollama! Full response:`, data);
    throw new Error("Ollama returned empty content");
  }
  
  console.log(`✅ Ollama response (${content.length} chars): ${content.substring(0, 150)}...`);
  return content;
}

/* --------------------------------------------------
   Routes
-------------------------------------------------- */

app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "ui", "index.html"));
});

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    provider: "ollama",
    model: OLLAMA_MODEL,
    ollamaHost: OLLAMA_HOST
  });
});

app.get("/characters", async (_req, res) => {
  try {
    const characters = await loadCharacters();
    const characterList = characters.map(char => ({
      name: char.name,
      hint: char.hint,
      image: char.image,
      origin: char.origin,
      learnedAt: char.learnedFrom?.timestamp || "pre-loaded",
      traitsCount: char.learnedFrom?.questions?.length || 0
    }));
    res.json({
      success: true,
      count: characterList.length,
      characters: characterList
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: "Failed to load characters"
    });
  }
});

app.post("/reset", (req, res) => {
  const s = getSession(req, res);
  s.ended = false;
  s.awaitingContinueConfirmation = false;
  s.hasMadeGuess = false; 
  s.messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: "Start the game." }
  ];
  res.json({ success: true, message: "Game reset" });
});



app.post("/ask", async (req, res) => {
  console.log(`\n📨 === NEW /ask REQUEST (timestamp: ${new Date().toISOString()}) ===`);
  console.log(`📝 Request body:`, JSON.stringify(req.body));
  
  const s = getSession(req, res);
  const { answer, characterName } = req.body || {};
  const lastMsg = s.messages[s.messages.length - 1];
  
  console.log(`📝 Answer: "${answer || '(none)'}"`);
  console.log(`📝 Character name: "${characterName || '(none)'}"`);
  console.log(`📝 Session messages count: ${s.messages.length}`);
  console.log(`📝 Last message role: ${lastMsg?.role}, content: "${lastMsg?.content?.substring(0, 50)}..."`);


  /* Phase 0: Learning always allowed */
  if (characterName) {
    await addCharacter(characterName, s.messages);
    s.ended = true;
    return res.json({
      success: true,
      message: `✅ Thank you! I learned about ${characterName}.`,
    });
  }

  /* Phase 1: Turn gate - only if no answer provided */
  if (lastMsg?.role === "assistant" && !answer) {
    return res.json({
      success: true,
      message: lastMsg.content,
    });
  }


  if (s.ended) {
    return res.json({
      success: true,
      message: "✅ Game already ended. Click Reset to play again.",
    });
  }

  /* ─────────────────────────────
     PHASE 3: USER INPUT
     This unlocks Ollama
     ───────────────────────────── */
  if (typeof answer !== "string" || !answer.trim()) {
    return res.json({
      success: true,
      message: lastMsg?.content ?? "Please answer the question.",
    });
  }

  s.messages.push({ role: "user", content: answer });

  /* ─────────────────────────────
     PHASE 4: ONLY PLACE Ollama RUNS
     ───────────────────────────── */
  let reply = await ollamaChat(OLLAMA_MODEL, s.messages);

  /* ─────────────────────────────
     PHASE 5: POST-PROCESS
     NO history mutation except below
     ───────────────────────────── */
  
  // Check for non-English characters (Chinese, Japanese, etc.)
  const hasNonEnglish = /[\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff]/.test(reply);
  if (hasNonEnglish) {
    console.log(`⚠️ Non-English characters detected in reply: "${reply}"`);
    // Remove non-English characters and clean up
    reply = reply.replace(/[\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff]/g, '').trim();
    // If reply is now empty or too short, use a default message
    if (reply.length < 10) {
      reply = "Thank you for playing! Click Reset to play again.";
    }
    console.log(`✅ Cleaned reply: "${reply}"`);
  }
  
  // Extract all previously asked questions (normalize for comparison)
  const previousQuestions = s.messages
    .filter(m => m.role === "assistant")
    .map(m => m.content.toLowerCase().trim().replace(/[?.!]/g, ''));
  
  let replyNormalized = reply.toLowerCase().trim().replace(/[?.!]/g, '');
  
  // Check if this exact question was already asked
  if (previousQuestions.includes(replyNormalized)) {
    console.log(`⚠️ Duplicate question detected: "${reply}"`);
    console.log(`🔄 Generating alternative question...`);
    
    // List of fallback questions that are generally useful
    const fallbackQuestions = [
      "Is your character from a video game?",
      "Is your character known for comedy?",
      "Is your character a villain?",
      "Does your character wear a costume?",
      "Is your character from a book series?",
      "Is your character a leader or ruler?",
      "Does your character have a sidekick?",
      "Is your character known for fighting?",
      "Does your character use technology?",
      "Is your character from the 21st century?"
    ];
    
    // Find a fallback question that hasn't been asked yet
    for (const fallback of fallbackQuestions) {
      const fallbackNormalized = fallback.toLowerCase().trim().replace(/[?.!]/g, '');
      if (!previousQuestions.includes(fallbackNormalized)) {
        reply = fallback;
        replyNormalized = fallbackNormalized;
        console.log(`✅ Using fallback question: "${reply}"`);
        break;
      }
    }
    
    // If all fallbacks were used, force a guess
    if (previousQuestions.includes(replyNormalized)) {
      console.log(`⚠️ All fallback questions exhausted, forcing guess...`);
      reply = "I think your character is Superman. Was I correct?";
      s.hasMadeGuess = true;
    }
  }
  if (
    reply.toLowerCase().includes("would you like to continue playing") &&
    !s.hasMadeGuess
  ) {
    reply = "Is your character male?";
  }

  // Check for contradictory questions
  const conversationText = s.messages
    .filter(m => m.role === "assistant" || m.role === "user")
    .map(m => m.content.toLowerCase())
    .join(" ");

  let replyLower = reply.toLowerCase();

  // Special case: If user said "No" to real person, confirm fictional
  const askedRealPerson = s.messages.some((m, i) =>
    m.role === "assistant" &&
    m.content.toLowerCase().includes("real person") &&
    s.messages[i + 1]?.role === "user" &&
    s.messages[i + 1]?.content.toLowerCase() === "no"
  );
  
  const askedFictional = s.messages.some(m =>
    m.role === "assistant" && m.content.toLowerCase().includes("fictional")
  );
  
  console.log(`🔍 Debug: askedRealPerson=${askedRealPerson}, askedFictional=${askedFictional}`);
  
  if (askedRealPerson && !askedFictional) {
    console.log(`✅ Forcing fictional confirmation question`);
    reply = "Is your character fictional?";
    // IMPORTANT: Update replyLower after changing reply
    replyLower = reply.toLowerCase();
  }
  
  // If fictional is confirmed, block "still alive" questions
  const confirmedFictional = s.messages.some((m, i) =>
    m.role === "assistant" &&
    m.content.toLowerCase().includes("fictional") &&
    s.messages[i + 1]?.role === "user" &&
    (s.messages[i + 1]?.content.toLowerCase() === "yes" ||
     s.messages[i + 1]?.content.toLowerCase() === "probably")
  );
  
  console.log(`🔍 confirmedFictional=${confirmedFictional}, reply contains "still alive"=${replyLower.includes("still alive")}`);
  console.log(`🔍 Current reply: "${reply}"`);
  
  if (confirmedFictional && (replyLower.includes("still alive") || replyLower.includes("alive today"))) {
    console.log(`⛔ Blocking "still alive" question for fictional character`);
    reply = "Is your character from a movie or TV series?";
    replyLower = reply.toLowerCase();
  }

  // If already established as animated Disney, don't ask about Marvel/DC
  if (conversationText.includes("disney") && conversationText.includes("yes")) {
    if (replyLower.includes("marvel") || replyLower.includes("dc universe")) {
      reply = "Does your character have magical powers?";
    }
  }

  // If already established as real person, don't ask about fictional universes
  const confirmedRealPerson = s.messages.some((m, i) =>
    m.role === "assistant" &&
    m.content.toLowerCase().includes("real person") &&
    s.messages[i + 1]?.role === "user" &&
    (s.messages[i + 1]?.content.toLowerCase() === "yes" ||
     s.messages[i + 1]?.content.toLowerCase() === "probably")
  );
  
  if (confirmedRealPerson) {
    if (replyLower.includes("marvel") || replyLower.includes("disney") ||
        replyLower.includes("anime") || replyLower.includes("animated")) {
      reply = "Is your character still alive?";
      replyLower = reply.toLowerCase();
    }
  }

  // If already established as fictional, don't ask about being alive or real
  if (confirmedFictional) {
    if (replyLower.includes("still alive") || replyLower.includes("alive today")) {
      reply = "Is your character from a movie or TV series?";
      replyLower = reply.toLowerCase();
    }
  }

  // If already established as not real person, don't ask if real
  if (conversationText.includes("real person") && conversationText.includes("no")) {
    if (replyLower.includes("real person") || replyLower.includes("actually exist")) {
      reply = "Is your character a superhero?";
    }
  }

  if (reply.startsWith("I think your character is")) {
    s.hasMadeGuess = true;
  }

  s.messages.push({ role: "assistant", content: reply });

  return res.json({
    success: true,
    message: reply,
  });
});


app.listen(PORT, () => {
  console.log(`✅ Ollama Akinator backend running at http://localhost:${PORT}`);
});


