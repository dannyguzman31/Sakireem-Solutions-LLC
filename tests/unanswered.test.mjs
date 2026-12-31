import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {splitReply} from "../netlify/unanswered.mjs";
import chat from "../netlify/functions/chat.mjs";

test("the hidden note never reaches the visitor", () => {
  assert.deepEqual(splitReply("We open at 9."),{reply:"We open at 9.",offer:false,question:null});
  assert.deepEqual(splitReply("Please call us.\n[[UNANSWERED: Do you take  walk-ins?]]"),{reply:"Please call us.",offer:false,question:"Do you take walk-ins?"});
  assert.deepEqual(splitReply("[[unanswered: ¿Hay estacionamiento?]]\nLlámenos."),{reply:"Llámenos.",offer:false,question:"¿Hay estacionamiento?"});
  assert.deepEqual(splitReply("Call us. [UNANSWERED: Parking?]"),{reply:"Call us.",offer:false,question:"Parking?"});
  for (const cut of ["[[UNANSWERED","[[UNANSWERED: Do you","[[UNANSWERED: Do you?]"]) assert.equal(splitReply(`Call us.\n${cut}`).reply,"Call us.");
  assert.equal(splitReply("Hours [[by appointment]] only.").reply,"Hours [[by appointment]] only.");
});

test("notes with contact details are not kept", () => {
  for (const note of ["Can you email a@b.com?","Call me at (602) 555-0142?","See https://x.example?","","x".repeat(201)]) {
    assert.equal(splitReply(`Hi [[UNANSWERED: ${note}]]`).question,null);
  }
  assert.equal(splitReply("Hi [[UNANSWERED: Do you open December 24, 2026?]]").question,"Do you open December 24, 2026?");
});

test("an unanswered question is saved without affecting the reply", async () => {
  const originalFetch = globalThis.fetch, originalError = console.error, originalEnv = {...process.env};
  Object.assign(process.env,{OPENAI_API_KEY:"test",CHAT_PREVIEW_CODE:"code",CHAT_MANAGER_MODE:"all",
    SUPABASE_URL:"https://test.supabase.co",SUPABASE_SECRET_KEY:"sb_secret_test"});
  let text, status = 200, saved, finished, sent;
  const errors = [];
  console.error = message => errors.push(message);
  globalThis.fetch = async (url,options) => {
    const body = JSON.parse(options.body);
    if (url.endsWith("/chat_widget_config")) return Response.json({name:"Client",language_mode:"both"});
    if (url.endsWith("/chat_admit_widget")) return Response.json({allowed:true,conversation_id:randomUUID()});
    if (url.endsWith("/chat_business_info")) return Response.json(null);
    if (url.endsWith("/chat_knowledge")) return Response.json("Facts");
    if (url.endsWith("/chat_source_passages")) return Response.json([]);
    if (url.endsWith("/chat_finish_with_transcript")) { finished = body; return Response.json(true); }
    if (url.endsWith("/chat_record_unanswered")) { saved = body; return Response.json(true,{status}); }
    sent = body;
    return Response.json({output:[{type:"message",content:[{type:"output_text",text}]}]});
  };
  const requestId = randomUUID();
  const ask = async () => {
    saved = finished = null;
    const response = await chat(new Request("https://chat.example/api/chat",{method:"POST",
      headers:{"X-Chat-Managed":"1","X-Chat-Preview-Code":"code"},
      body:JSON.stringify({bot:"client",language:"en",message:"Can I walk in?",history:[],requestId})}));
    return {status:response.status,...await response.json()};
  };
  try {
    text = "Please call us.\n[[UNANSWERED: Do you take walk-ins?]]";
    assert.equal((await ask()).reply,"Please call us.");
    assert.match(sent.instructions,/\[\[UNANSWERED:/);
    assert.deepEqual(saved,{p_request:requestId,p_question:"Do you take walk-ins?",p_language:"en"});
    assert.equal(finished.p_reply,"Please call us.");
    status = 404;
    assert.equal((await ask()).status,200);
    assert.deepEqual(errors,[]);
    status = 500;
    assert.equal((await ask()).reply,"Please call us.");
    assert.deepEqual(errors,["Unanswered question could not be saved"]);
    text = "We open at 9.";
    await ask();
    assert.equal(saved,null);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
    for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
    Object.assign(process.env,originalEnv);
  }
});
