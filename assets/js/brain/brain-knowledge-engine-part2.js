/* Swar-Sadhika Nano Brain — Local Knowledge Engine Part 2. Local, provenance-aware, append-only knowledge records; no network, remote code, model inference or automatic fact verification. */
import {assertSafeBrainIdPart2,cloneSafeJsonPart2} from "./brain-security-part2.js";
export const BRAIN_KNOWLEDGE_VERSION_PART2="1.2.2";
const RECORD_SCHEMA="swar-sadhika.knowledge-record",REVIEW_SCHEMA="swar-sadhika.knowledge-review",READER="knowledge.reader",WRITER="knowledge.proposer",REVIEWER="knowledge.reviewer",MAX_SCAN=500,MAX_RESULTS=100,MAX_CONTENT=32768,MAX_TITLE=180,MAX_TAGS=24,MAX_SOURCE=512,APPROVAL_TTL=60000,TYPES=new Set(["shloka","mantra","stotra","richa","sutra","grammar","pronunciation","concept","historical-claim","other"]),SOURCE_KINDS=new Set(["primary","secondary","oral-tradition","user-supplied","unknown"]),SECRET_KEYS=/(?:password|passwd|passphrase|secret|access.?token|refresh.?token|api.?key|private.?key|credential)/i;
export class BrainKnowledgeErrorPart2 extends Error{constructor(message,code="BRAIN_KNOWLEDGE_ERROR",details=null,cause=null){super(message);this.name="BrainKnowledgeErrorPart2";this.code=code;if(details)this.details=details;if(cause)this.cause=cause;}}
function fail(message,code,details=null,cause=null){throw new BrainKnowledgeErrorPart2(message,code,details,cause);}
const REVIEW_LOCK_PREFIX="swar-sadhika.knowledge-review:";
const REVIEW_QUEUES=new Map();

function assertTaskActive(signal){
  if(!signal||signal.aborted)fail("Knowledge Task रद्द किया गया।","TASK_ABORTED");
}

function normalizeResultLimit(value){
  const limit=value===undefined?MAX_RESULTS:value;
  if(!Number.isInteger(limit)||limit<1||limit>MAX_RESULTS){
    fail("Knowledge Result limit 1 से 100 के बीच होना चाहिए।","INVALID_KNOWLEDGE_LIMIT");
  }
  return limit;
}

// Web Locks coordinate separate Controllers/tabs when available. The local
// queue serializes distinct Core instances in the same App JavaScript realm.
async function withKnowledgeReviewLock(host,recordId,signal,operation){
  const lockName=REVIEW_LOCK_PREFIX+recordId;
  const lockManager=host&&host.navigator&&host.navigator.locks;
  if(lockManager&&typeof lockManager.request==="function"){
    return lockManager.request(lockName,{mode:"exclusive",signal},async()=>{
      assertTaskActive(signal);
      return operation();
    });
  }
  const previous=REVIEW_QUEUES.get(lockName)||Promise.resolve();
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const queued=previous.catch(()=>{}).then(()=>gate);
  REVIEW_QUEUES.set(lockName,queued);
  await previous.catch(()=>{});
  try{
    assertTaskActive(signal);
    return await operation();
  }finally{
    release();
    if(REVIEW_QUEUES.get(lockName)===queued)REVIEW_QUEUES.delete(lockName);
  }
}
function freezeSafe(value){const safe=cloneSafeJsonPart2(value);const visit=item=>{if(!item||typeof item!=="object"||Object.isFrozen(item))return item;Object.keys(item).forEach(key=>visit(item[key]));return Object.freeze(item);};return visit(safe);}
function makeId(prefix,host,sequence){const now=host&&host.Date&&typeof host.Date.now==="function"?host.Date.now():Date.now(),random=host&&host.crypto&&typeof host.crypto.randomUUID==="function"?host.crypto.randomUUID().replace(/-/g,""):Math.random().toString(36).slice(2,14);return prefix+"-"+Number(now).toString(36)+"-"+sequence.toString(36)+"-"+random;}
function assertNoSecrets(value,path="knowledge",depth=0){if(depth>20)fail("Knowledge Content की nesting सीमा पार हुई।","CONTENT_DEPTH_LIMIT");if(!value||typeof value!=="object")return;for(const key of Object.keys(value)){if(SECRET_KEYS.test(key))fail("Credential-जैसी property अस्वीकृत है: "+path+"."+key,"SECRET_FIELD_REJECTED");assertNoSecrets(value[key],path+"."+key,depth+1);}}
function normalizeTags(tags){if(tags===undefined)return Object.freeze([]);if(!Array.isArray(tags)||tags.length>MAX_TAGS)fail("Tags की सूची 0 से 24 items के बीच होनी चाहिए।","INVALID_TAGS");const out=[],seen=new Set();for(const raw of tags){if(typeof raw!=="string")fail("प्रत्येक Tag पाठ होना चाहिए।","INVALID_TAG");const tag=raw.trim().normalize("NFC").toLocaleLowerCase();if(!tag||tag.length>40)fail("Tag खाली या 40 वर्णों से बड़ा है।","INVALID_TAG");if(!seen.has(tag)){seen.add(tag);out.push(tag);}}return Object.freeze(out);}
function normalizeSource(source){const safe=cloneSafeJsonPart2(source);if(!safe||typeof safe!=="object"||Array.isArray(safe))fail("Knowledge के लिए स्रोत-विवरण आवश्यक है।","INVALID_KNOWLEDGE_SOURCE");assertNoSecrets(safe,"source");const allowed=new Set(["kind","title","author","locator","url","notes"]);if(Object.keys(safe).some(key=>!allowed.has(key)))fail("Knowledge Source में अज्ञात property मिली।","UNKNOWN_SOURCE_PROPERTY");if(typeof safe.kind!=="string"||!SOURCE_KINDS.has(safe.kind))fail("Source kind अमान्य है।","INVALID_SOURCE_KIND");if(typeof safe.title!=="string"||!safe.title.trim()||safe.title.trim().length>MAX_SOURCE)fail("Source title 1 से 512 वर्णों का होना चाहिए।","INVALID_SOURCE_TITLE");for(const key of ["author","locator","notes"])if(safe[key]!==undefined&&(typeof safe[key]!=="string"||safe[key].length>MAX_SOURCE))fail("Source "+key+" का प्रकार या आकार अमान्य है।","INVALID_SOURCE_FIELD");let url="";if(safe.url!==undefined&&safe.url!==""){if(typeof safe.url!=="string"||safe.url.length>MAX_SOURCE)fail("Source URL अमान्य है।","INVALID_SOURCE_URL");let parsed;try{parsed=new URL(safe.url);}catch(_){fail("Source URL parse नहीं हो सका।","INVALID_SOURCE_URL");}if(parsed.protocol!=="https:"||parsed.username||parsed.password)fail("Source URL में HTTPS और बिना credentials वाला address आवश्यक है।","UNSAFE_SOURCE_URL");url=parsed.href;}return Object.freeze({kind:safe.kind,title:safe.title.trim(),author:typeof safe.author==="string"?safe.author.trim():"",locator:typeof safe.locator==="string"?safe.locator.trim():"",url,notes:typeof safe.notes==="string"?safe.notes.trim():""});}
function normalizeKnowledgeInput(input){if(!input||typeof input!=="object"||Array.isArray(input))fail("Knowledge Proposal साधारण Object होना चाहिए।","INVALID_KNOWLEDGE_INPUT");const safe=cloneSafeJsonPart2(input);assertNoSecrets(safe);const allowed=new Set(["type","title","content","language","tags","source","confidence","importance"]);if(Object.keys(safe).some(key=>!allowed.has(key)))fail("Knowledge Proposal में अज्ञात property मिली।","UNKNOWN_KNOWLEDGE_PROPERTY");if(typeof safe.type!=="string"||!TYPES.has(safe.type))fail("Knowledge type स्वीकृत सूची में होना चाहिए।","INVALID_KNOWLEDGE_TYPE");if(typeof safe.title!=="string"||!safe.title.trim()||safe.title.trim().length>MAX_TITLE)fail("Knowledge title 1 से 180 वर्णों का होना चाहिए।","INVALID_KNOWLEDGE_TITLE");if(typeof safe.content!=="string"||!safe.content.trim())fail("Knowledge content गैर-रिक्त पाठ होना चाहिए।","INVALID_KNOWLEDGE_CONTENT");const content=safe.content.normalize("NFC").trim();if(content.length>MAX_CONTENT)fail("Knowledge content 32 KiB सीमा से बड़ा है।","KNOWLEDGE_CONTENT_TOO_LARGE");const language=safe.language===undefined?"sa":safe.language;if(typeof language!=="string"||!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(language))fail("Knowledge language code अमान्य है।","INVALID_KNOWLEDGE_LANGUAGE");const confidence=safe.confidence===undefined?0.5:safe.confidence;if(typeof confidence!=="number"||!Number.isFinite(confidence)||confidence<0||confidence>1)fail("Confidence 0 से 1 के बीच होना चाहिए।","INVALID_KNOWLEDGE_CONFIDENCE");const importance=safe.importance===undefined?3:safe.importance;if(!Number.isInteger(importance)||importance<1||importance>5)fail("Importance 1 से 5 के बीच पूर्णांक होना चाहिए।","INVALID_KNOWLEDGE_IMPORTANCE");return Object.freeze({type:safe.type,title:safe.title.trim().normalize("NFC"),content,language,tags:normalizeTags(safe.tags),source:normalizeSource(safe.source),confidence,importance});}
function normalizeQuery(query){if(typeof query!=="string"||!query.trim()||query.trim().length>200)fail("Knowledge Search Query 1 से 200 वर्णों का होना चाहिए।","INVALID_SEARCH_QUERY");return query.trim().normalize("NFC").toLocaleLowerCase();}
function tokenize(value){return [...new Set(value.split(/[^\p{L}\p{N}]+/u).filter(Boolean))];}
function scoreRecord(record,query,tokens){const title=record.title.toLocaleLowerCase(),searchable=[title,record.content.toLocaleLowerCase(),record.type,record.language,...(record.tags||[]),record.source?.title?.toLocaleLowerCase()||""].join(" ");let score=title===query?30:title.includes(query)?15:0;if(searchable.includes(query))score+=5;for(const token of tokens)if(title.includes(token))score+=4;else if(searchable.includes(token))score+=1;return score;}
function isValidPersistedKnowledge(record){
  if(!record||record.schema!==RECORD_SCHEMA||record.status!=="proposed"||
      record.provenance!=="user-approved-local-proposal"||
      !Number.isFinite(record.createdAt)||!Number.isFinite(record.updatedAt))return false;
  try{
    assertSafeBrainIdPart2(record.id,"Knowledge Record ID");
    normalizeKnowledgeInput({
      type:record.type,
      title:record.title,
      content:record.content,
      language:record.language,
      tags:record.tags,
      source:record.source,
      confidence:record.confidence,
      importance:record.importance
    });
    return true;
  }catch(_){return false;}
}
function isValidPersistedReview(item){
  if(!item||item.schema!==REVIEW_SCHEMA||
      item.provenance!=="user-approved-knowledge-review"||
      !Number.isFinite(item.createdAt)||
      !["accepted","rejected"].includes(item.decision)||
      typeof item.note!=="string"||item.note.length>1000)return false;
  try{
    assertSafeBrainIdPart2(item.id,"Knowledge Review ID");
    assertSafeBrainIdPart2(item.targetId,"Knowledge Review Target ID");
    return true;
  }catch(_){return false;}
}
function decorateRecords(records,reviewIndexComplete=true){
  const reviews=new Map();
  for(const item of records){
    if(!isValidPersistedReview(item))continue;
    const old=reviews.get(item.targetId);
    if(!old||item.createdAt>old.createdAt)reviews.set(item.targetId,item);
  }
  return records
    .filter(isValidPersistedKnowledge)
    .map(record=>{
      const review=reviews.get(record.id)||null;
      return Object.freeze({
        ...record,
        review:review?Object.freeze({
          decision:review.decision,
          reviewedAt:review.createdAt,
          note:review.note
        }):null,
        status:review?review.decision:(reviewIndexComplete?"proposed":"review-unresolved"),
        reviewIndexComplete
      });
    });
}

export function createBrainKnowledgeEnginePart2(options={}){
  const core=options.core,host=options.host||globalThis;
  if(!core||typeof core.getStatus!=="function"||
      typeof core.registerModule!=="function"||
      typeof core.unregisterModule!=="function"||
      typeof core.runTask!=="function"||
      typeof core.requestCapabilities!=="function"){
    fail("Knowledge Engine को वास्तविक Central Brain Core आवश्यक है。","CORE_CONTRACT_REQUIRED");
  }

  const EventCtor=host&&typeof host.Event==="function"
    ?host.Event
    :typeof Event==="function"?Event:null;
  let state="new",initPromise=null,disposePromise=null,sequence=0;
  const approvals=new Map(),activeTasks=new Map();
  let readerRegistered=false,writerRegistered=false,reviewerRegistered=false;

  function assertReady(){
    if(state==="disposed"||state==="disposing"){
      fail("Knowledge Engine बंद हो चुका है।","KNOWLEDGE_ENGINE_DISPOSED");
    }
    if(state!=="ready"){
      fail("Knowledge Engine अभी Initialize नहीं हुआ है।","KNOWLEDGE_ENGINE_NOT_READY");
    }
    if(core.getStatus()?.state!=="ready"){
      fail("Central Brain Core Ready स्थिति में नहीं है।","CORE_NOT_READY");
    }
  }

  function issueWriteApproval(event){
    assertReady();
    if(!EventCtor||!(event instanceof EventCtor)||event.isTrusted!==true||
        !["click","pointerup","keydown"].includes(event.type)){
      fail("Knowledge Write के लिए वास्तविक User Gesture आवश्यक है。","USER_GESTURE_REQUIRED");
    }
    const now=Date.now();
    for(const [id,time]of approvals){
      if(now-time>APPROVAL_TTL)approvals.delete(id);
    }
    if(approvals.size>=16){
      fail("एक समय में अधिकतम 16 अप्रयुक्त Knowledge Approvals रखे जा सकते हैं。","APPROVAL_LIMIT");
    }
    const id=makeId("knowledge-approval",host,++sequence);
    approvals.set(id,now);
    return Object.freeze({
      id,
      purpose:"single-knowledge-write-or-review",
      expiresInMs:APPROVAL_TTL
    });
  }

  function consumeApproval(id){
    if(typeof id!=="string"){
      fail("Knowledge Write से पहले अलग User Approval आवश्यक है。","APPROVAL_REQUIRED");
    }
    const time=approvals.get(id);
    approvals.delete(id);
    if(!Number.isFinite(time)||Date.now()-time>APPROVAL_TTL){
      fail("Knowledge Approval अनुपस्थित, पहले उपयोग किया हुआ या Expired है。","APPROVAL_INVALID");
    }
  }

  async function run(moduleId,operation,input={}){
    assertReady();
    const taskId=makeId("knowledge-task",host,++sequence);
    let resolveCompletion;
    const completion=new Promise(resolve=>{resolveCompletion=resolve;});
    activeTasks.set(taskId,completion);

    let taskPromise;
    try{
      // Core emits brain:task-started synchronously. Register this completion
      // first so a listener can cancel/dispose without escaping task cleanup.
      taskPromise=core.runTask(moduleId,{operation,...input},{id:taskId});
    }catch(error){
      activeTasks.delete(taskId);
      resolveCompletion();
      throw error;
    }
    Promise.resolve(taskPromise).then(resolveCompletion,resolveCompletion);

    try{
      return (await taskPromise).output;
    }finally{
      activeTasks.delete(taskId);
    }
  }

  function registerOne(descriptor,markRegistered){
    if(state==="disposing"||state==="disposed"){
      fail("Knowledge Engine बंद होने के दौरान Module Registration रोका गया。","KNOWLEDGE_ENGINE_DISPOSED");
    }
    core.registerModule(descriptor);
    markRegistered(true);
    if(state==="disposing"||state==="disposed"){
      fail("Knowledge Engine बंद होने के दौरान Module Registration रोका गया。","KNOWLEDGE_ENGINE_DISPOSED");
    }
  }

  function registerModules(){
    registerOne({
      id:READER,
      title:"Local Provenance-Aware Knowledge Reader",
      version:BRAIN_KNOWLEDGE_VERSION_PART2,
      risk:"medium",
      capabilities:["knowledge.read","memory.read"],
      execute:async({memory,input,signal})=>{
        assertTaskActive(signal);
        if(!memory)fail("Core ने Capability-checked Memory Facade नहीं दिया。","MEMORY_FACADE_REQUIRED");
        if(!input||typeof input!=="object"||Array.isArray(input)){
          fail("Knowledge Reader Input साधारण Object होना चाहिए。","INVALID_KNOWLEDGE_TASK_INPUT");
        }
        if(input.operation==="get"){
          assertSafeBrainIdPart2(input.recordId,"Knowledge Record ID");
          const record=await memory.getRecord(input.recordId);
          assertTaskActive(signal);
          if(!record||record.schema!==RECORD_SCHEMA)return null;
          const all=await memory.listRecords({limit:MAX_SCAN});
          assertTaskActive(signal);
          return decorateRecords(
            [record,...all.filter(item=>item?.schema===REVIEW_SCHEMA)],
            all.length<MAX_SCAN
          ).find(item=>item.id===record.id)||null;
        }
        if(input.operation==="list"||input.operation==="search"){
          const limit=normalizeResultLimit(input.limit);
          if(input.operation==="search"&&input.includeProposed!==undefined&&
              typeof input.includeProposed!=="boolean"){
            fail("includeProposed केवल boolean हो सकता है。","INVALID_KNOWLEDGE_SEARCH_OPTIONS");
          }
          const all=await memory.listRecords({limit:MAX_SCAN});
          assertTaskActive(signal);
          const reviewIndexComplete=all.length<MAX_SCAN;
          const records=decorateRecords(all,reviewIndexComplete);
          if(input.operation==="list"){
            return{
              records:records.sort((a,b)=>b.createdAt-a.createdAt).slice(0,limit),
              truncated:!reviewIndexComplete,
              reviewIndexComplete
            };
          }
          const query=normalizeQuery(input.query);
          const tokens=tokenize(query);
          const results=records
            .filter(record=>record.status==="accepted"||
              (input.includeProposed===true&&record.status==="proposed"))
            .map(record=>({record,score:scoreRecord(record,query,tokens)}))
            .filter(item=>item.score>0)
            .sort((a,b)=>b.score-a.score||
              b.record.importance-a.record.importance||
              b.record.createdAt-a.record.createdAt)
            .slice(0,limit);
          return{results,truncated:!reviewIndexComplete,reviewIndexComplete};
        }
        fail("अज्ञात Knowledge Read Operation है。","UNKNOWN_KNOWLEDGE_OPERATION");
      }
    },value=>{readerRegistered=value;});

    registerOne({
      id:WRITER,
      title:"User-Approved Local Knowledge Proposer",
      version:BRAIN_KNOWLEDGE_VERSION_PART2,
      risk:"high",
      capabilities:["knowledge.propose","memory.write"],
      execute:async({memory,input,signal})=>{
        assertTaskActive(signal);
        if(!memory)fail("Core ने Capability-checked Memory Facade नहीं दिया。","MEMORY_FACADE_REQUIRED");
        if(!input||typeof input!=="object"||Array.isArray(input)){
          fail("Knowledge Writer Input साधारण Object होना चाहिए。","INVALID_KNOWLEDGE_TASK_INPUT");
        }
        if(input.operation!=="propose"){
          fail("Knowledge Proposer केवल नया Proposal जोड़ सकता है。","UNKNOWN_KNOWLEDGE_OPERATION");
        }
        consumeApproval(input.approvalId);
        const normalized=normalizeKnowledgeInput(input.record);
        assertTaskActive(signal);
        const now=Date.now();
        const record={
          schema:RECORD_SCHEMA,
          id:makeId("knowledge",host,++sequence),
          ...normalized,
          status:"proposed",
          createdAt:now,
          updatedAt:now,
          provenance:"user-approved-local-proposal"
        };
        assertTaskActive(signal);
        await memory.putRecord(record);
        return record;
      }
    },value=>{writerRegistered=value;});

    // Reviewing is intentionally separate from proposing. It needs read and
    // write access to the Memory facade; a proposal-only grant must not imply
    // permission to inspect existing records.
    registerOne({
      id:REVIEWER,
      title:"User-Approved Append-Only Knowledge Reviewer",
      version:BRAIN_KNOWLEDGE_VERSION_PART2,
      risk:"high",
      capabilities:["knowledge.propose","memory.read","memory.write"],
      execute:async({memory,input,signal})=>{
        assertTaskActive(signal);
        if(!memory)fail("Core ने Capability-checked Memory Facade नहीं दिया。","MEMORY_FACADE_REQUIRED");
        if(!input||typeof input!=="object"||Array.isArray(input)){
          fail("Knowledge Review Input साधारण Object होना चाहिए。","INVALID_KNOWLEDGE_TASK_INPUT");
        }
        if(input.operation!=="review"){
          fail("Knowledge Reviewer केवल Review record जोड़ सकता है।","UNKNOWN_KNOWLEDGE_OPERATION");
        }
        assertSafeBrainIdPart2(input.recordId,"Knowledge Record ID");
        if(input.decision!=="accepted"&&input.decision!=="rejected"){
          fail("Knowledge Review decision accepted या rejected होना चाहिए。","INVALID_REVIEW_DECISION");
        }
        if(input.note!==undefined&&(typeof input.note!=="string"||input.note.length>1000)){
          fail("Review Note 1000 वर्णों से अधिक नहीं हो सकता。","INVALID_REVIEW_NOTE");
        }
        consumeApproval(input.approvalId);
        return withKnowledgeReviewLock(host,input.recordId,signal,async()=>{
          assertTaskActive(signal);
          const target=await memory.getRecord(input.recordId);
          assertTaskActive(signal);
          if(!isValidPersistedKnowledge(target)){
            fail("Review के लिए वैध Knowledge Proposal नहीं मिला。","KNOWLEDGE_RECORD_NOT_FOUND");
          }
          const all=await memory.listRecords({limit:MAX_SCAN});
          assertTaskActive(signal);
          if(all.some(item=>isValidPersistedReview(item)&&item.targetId===target.id)){
            fail("इस Knowledge Proposal का Review पहले ही दर्ज हो चुका है。","KNOWLEDGE_ALREADY_REVIEWED");
          }
          const review={
            schema:REVIEW_SCHEMA,
            id:makeId("knowledge-review",host,++sequence),
            targetId:target.id,
            decision:input.decision,
            note:typeof input.note==="string"?input.note.trim().slice(0,1000):"",
            createdAt:Date.now(),
            provenance:"user-approved-knowledge-review"
          };
          assertTaskActive(signal);
          await memory.putRecord(review);
          return review;
        });
      }
    },value=>{reviewerRegistered=value;});
  }

async function initialize(){
  if(state==="disposed"||state==="disposing"){
    fail("Knowledge Engine बंद हो चुका है。","KNOWLEDGE_ENGINE_DISPOSED");
  }
  if(state==="ready")return diagnostics();
  if(initPromise)return initPromise;
  state="initializing";
  const task=Promise.resolve().then(async()=>{
    try{
      if(state==="disposing"||state==="disposed"){
        fail("Knowledge Engine बंद होने के दौरान Initialize रोका गया。","KNOWLEDGE_ENGINE_DISPOSED");
      }
      if(core.getStatus()?.state!=="ready"){
        fail("पहले Central Brain Core Initialize होना आवश्यक है。","CORE_NOT_READY");
      }
      registerModules();
      if(state==="disposing"||state==="disposed"){
        fail("Knowledge Engine बंद होने के दौरान Initialize रोका गया。","KNOWLEDGE_ENGINE_DISPOSED");
      }
      state="ready";
      return diagnostics();
    }catch(error){
      if(reviewerRegistered){try{core.unregisterModule(REVIEWER);}catch(_){}reviewerRegistered=false;}
      if(writerRegistered){try{core.unregisterModule(WRITER);}catch(_){}writerRegistered=false;}
      if(readerRegistered){try{core.unregisterModule(READER);}catch(_){}readerRegistered=false;}
      if(state!=="disposing"&&state!=="disposed")state="failed";
      initPromise=null;
      if(error instanceof BrainKnowledgeErrorPart2)throw error;
      throw new BrainKnowledgeErrorPart2("Knowledge Engine Registration विफल हुआ।","KNOWLEDGE_ENGINE_INIT_FAILED",null,error);
    }
  });
  // Publish the Promise before registration emits synchronously to App listeners.
  initPromise=task;
  return task;
}
function requestPermissions(event,options={}){
  assertReady();
  if(!options||typeof options!=="object"||Array.isArray(options)){
    fail("Permission विकल्प साधारण Object होने चाहिए。","INVALID_PERMISSION_OPTIONS");
  }
  const safe=cloneSafeJsonPart2(options);
  if(Object.keys(safe).some(key=>!["read","propose","review"].includes(key))||
      ["read","propose","review"].some(key=>safe[key]!==undefined&&typeof safe[key]!=="boolean")){
    fail("Permission विकल्पों में केवल boolean read/propose/review स्वीकार्य हैं。","INVALID_PERMISSION_OPTIONS");
  }
  const requested=[];
  if(safe.read===true)requested.push("knowledge.read","memory.read");
  if(safe.propose===true)requested.push("knowledge.propose","memory.write");
  if(safe.review===true)requested.push("knowledge.propose","memory.read","memory.write");
  if(!requested.length)fail("कम-से-कम एक Knowledge Permission स्पष्ट रूप से चुनना आवश्यक है。","EMPTY_PERMISSION_REQUEST");
  return core.requestCapabilities([...new Set(requested)],event);
}
async function propose(input,approval){const normalized=normalizeKnowledgeInput(input);return run(WRITER,"propose",{record:normalized,approvalId:approval?.id});}
async function review(recordId,decision,approval,note=""){assertSafeBrainIdPart2(recordId,"Knowledge Record ID");if(typeof note!=="string"||note.length>1000)fail("Review Note 1000 वर्णों से अधिक नहीं हो सकता।","INVALID_REVIEW_NOTE");return run(REVIEWER,"review",{recordId,decision,note,approvalId:approval?.id});}
async function get(recordId){assertSafeBrainIdPart2(recordId,"Knowledge Record ID");return run(READER,"get",{recordId});}
async function list(options={}){if(!options||typeof options!=="object"||Array.isArray(options))fail("Knowledge List विकल्प साधारण Object होने चाहिए।","INVALID_LIST_OPTIONS");const safe=cloneSafeJsonPart2(options);if(Object.keys(safe).some(key=>key!=="limit"))fail("Knowledge List में केवल limit स्वीकार्य है।","INVALID_LIST_OPTIONS");const limit=safe.limit===undefined?MAX_RESULTS:safe.limit;if(!Number.isInteger(limit)||limit<1||limit>MAX_RESULTS)fail("Knowledge List limit 1 से 100 के बीच होना चाहिए।","INVALID_KNOWLEDGE_LIMIT");return run(READER,"list",{limit});}
async function search(query,options={}){const normalized=normalizeQuery(query);if(!options||typeof options!=="object"||Array.isArray(options))fail("Knowledge Search विकल्प साधारण Object होने चाहिए।","INVALID_SEARCH_OPTIONS");const safe=cloneSafeJsonPart2(options);if(Object.keys(safe).some(key=>key!=="limit"&&key!=="includeProposed")||(safe.includeProposed!==undefined&&typeof safe.includeProposed!=="boolean"))fail("Search विकल्पों में केवल limit और boolean includeProposed स्वीकार्य हैं।","INVALID_SEARCH_OPTIONS");const limit=safe.limit===undefined?MAX_RESULTS:safe.limit;if(!Number.isInteger(limit)||limit<1||limit>MAX_RESULTS)fail("Knowledge Search limit 1 से 100 के बीच होना चाहिए।","INVALID_KNOWLEDGE_LIMIT");return run(READER,"search",{query:normalized,limit,includeProposed:safe.includeProposed===true});}
async function cancelActiveTasks(reason="knowledge-engine-paused"){
  assertReady();
  const pending=[...activeTasks.entries()];
  for(const [id]of pending){try{core.cancelTask(id,reason);}catch(_){}}
  if(pending.length)await Promise.allSettled(pending.map(([,completion])=>completion));
  return pending.length;
}
function diagnostics(){
  return Object.freeze({
    version:BRAIN_KNOWLEDGE_VERSION_PART2,
    state,
    initialized:state==="ready",
    storage:"through-core-capability-checked-memory-facade",
    persistence:"local-indexeddb-via-integration",
    networkAccess:"none",
    executableKnowledge:"not-accepted",
    automaticFactVerification:"not-installed",
    reviewModel:"append-only-user-review-records",
    defaultSearchScope:"accepted-only",
    invalidStoredRecords:"ignored-after-schema-validation",
    maxScanRecords:MAX_SCAN,
    maxResults:MAX_RESULTS,
    registeredModules:Object.freeze({
      reader:readerRegistered,
      proposer:writerRegistered,
      reviewer:reviewerRegistered
    }),
    activeTaskCount:activeTasks.size,
    coreState:core.getStatus().state
  });
}
function dispose(){
  if(disposePromise)return disposePromise;
  if(state==="disposed")return Promise.resolve(false);
  state="disposing";
  const pendingInitialization=initPromise;
  const pending=[...activeTasks.entries()];
  let resolveDispose,rejectDispose;
  disposePromise=new Promise((resolve,reject)=>{
    resolveDispose=resolve;
    rejectDispose=reject;
  });
  // Cancel active Core tasks synchronously, before awaiting initialization.
  // Core queues module execution after brain:task-started; delaying this abort
  // by even one microtask can allow a Reader/Writer to begin after disposal.
  const disposal=(async()=>{
    approvals.clear();
    try{
      for(const [id]of pending){
        try{core.cancelTask(id,"knowledge-engine-disposed");}catch(_){}
      }
      if(pendingInitialization){try{await pendingInitialization;}catch(_){}}
      if(pending.length){
        await Promise.allSettled(pending.map(([,completion])=>completion));
      }
      if(reviewerRegistered){try{core.unregisterModule(REVIEWER);}catch(_){}reviewerRegistered=false;}
      if(writerRegistered){try{core.unregisterModule(WRITER);}catch(_){}writerRegistered=false;}
      if(readerRegistered){try{core.unregisterModule(READER);}catch(_){}readerRegistered=false;}
      return true;
    }finally{
      approvals.clear();
      activeTasks.clear();
      state="disposed";
    }
  })();
  disposal.then(resolveDispose,rejectDispose);
  return disposePromise;
}
return Object.freeze({version:BRAIN_KNOWLEDGE_VERSION_PART2,initialize,requestPermissions,issueWriteApproval,propose,review,get,list,search,cancelActiveTasks,diagnostics,dispose});}
function createTestCore(options={}){
  const modules=new Map();
  const records=options.records instanceof Map?options.records:new Map();
  const hooks=options.hooks&&typeof options.hooks==="object"?options.hooks:{};
  const grants=new Set();
  const controllers=new Map();
  return{
    getStatus:()=>({state:"ready"}),
    registerModule(descriptor){
      if(modules.has(descriptor.id))fail("duplicate test module","DUPLICATE_MODULE");
      modules.set(descriptor.id,descriptor);
      if(typeof hooks.afterRegisterModule==="function"){
        hooks.afterRegisterModule({moduleId:descriptor.id,descriptor});
      }
      return{id:descriptor.id};
    },
    unregisterModule:id=>modules.delete(id),
    requestCapabilities(capabilities){
      capabilities.forEach(item=>grants.add(item));
      return capabilities.slice();
    },
    async runTask(id,input,opts){
      const module=modules.get(id);
      if(!module)fail("module missing","MODULE_NOT_REGISTERED");
      const missing=module.capabilities.filter(item=>!grants.has(item));
      if(missing.length)fail("capability required","CAPABILITY_REQUIRED",{missingCapabilities:missing});
      const memory={
        async getRecord(key){
          if(typeof hooks.beforeGetRecord==="function")await hooks.beforeGetRecord(key);
          return records.has(key)?freezeSafe(records.get(key)):null;
        },
        async listRecords(options={}){
          if(typeof hooks.beforeListRecords==="function")await hooks.beforeListRecords(options);
          return[...records.values()].slice(0,options.limit||MAX_SCAN).map(freezeSafe);
        },
        async putRecord(record){
          if(typeof hooks.beforePutRecord==="function")await hooks.beforePutRecord(record);
          if(records.has(record.id))fail("duplicate test record","STORAGE_KEY_CONFLICT");
          records.set(record.id,cloneSafeJsonPart2(record));
          return true;
        }
      };
      const controller=new AbortController();
      controllers.set(opts.id,controller);
      try{
        // Match the real Core contract: the task-start event is synchronous,
        // while the executor begins only in the following microtask.
        if(typeof hooks.onTaskStarted==="function"){
          hooks.onTaskStarted({taskId:opts.id,moduleId:id,startedAt:Date.now()});
        }
        if(controller.signal.aborted){
          fail("test task cancelled before executor start","TASK_ABORTED");
        }
        const output=await module.execute({
          taskId:opts.id,
          module,
          input:freezeSafe(input),
          signal:controller.signal,
          memory
        });
        if(controller.signal.aborted)fail("test task cancelled","TASK_ABORTED");
        return{taskId:opts.id,status:"completed",output:freezeSafe(output)};
      }finally{
        controllers.delete(opts.id);
      }
    },
    cancelTask(taskId,reason="cancelled"){
      const controller=controllers.get(taskId);
      if(!controller)return false;
      if(!controller.signal.aborted)controller.abort(reason);
      return true;
    },
    modules,
    records
  };
}
class KnowledgeTestEventPart2{constructor(type){this.type=type;this.isTrusted=true;}}
export async function selfTest(){
  const checks=[];
  const check=(id,passed,message="")=>checks.push({
    id,passed:Boolean(passed),...(message?{message:String(message).slice(0,1200)}:{})
  });
  const fakeCore=createTestCore();
  const host={
    Event:KnowledgeTestEventPart2,
    Date,
    Math,
    crypto:{randomUUID:()=>"01234567-89ab-cdef-0123-456789abcdef"}
  };
  let engine=null;
  try{
    let invalid=false;
    try{createBrainKnowledgeEnginePart2({core:{}});}
    catch(error){invalid=error.code==="CORE_CONTRACT_REQUIRED";}
    check("knowledge-engine-requires-central-core-contract",invalid);

    const notReady={...fakeCore,getStatus:()=>({state:"new"})};
    let premature=false;
    try{await createBrainKnowledgeEnginePart2({core:notReady,host}).initialize();}
    catch(error){premature=error.code==="CORE_NOT_READY";}
    check("knowledge-engine-requires-ready-core",premature);

    engine=createBrainKnowledgeEnginePart2({core:fakeCore,host});
    await engine.initialize();
    const registered=engine.diagnostics().registeredModules;
    check("reader-proposer-and-reviewer-register-with-core",
      registered.reader&&registered.proposer&&registered.reviewer);

    let forged=false;
    try{engine.issueWriteApproval({type:"click",isTrusted:true});}
    catch(error){forged=error.code==="USER_GESTURE_REQUIRED";}
    check("forged-user-gesture-rejected",forged);

    let denied=false;
    try{await engine.list();}
    catch(error){denied=error.code==="CAPABILITY_REQUIRED";}
    check("knowledge-read-is-default-deny",denied);

    engine.requestPermissions(new KnowledgeTestEventPart2("click"),{read:true});
    const directLimitRejected=await fakeCore.runTask(READER,{operation:"list",limit:MAX_RESULTS+1},{id:"knowledge-reader-invalid-limit"})
      .then(()=>false,error=>error.code==="INVALID_KNOWLEDGE_LIMIT");
    const directSearchLimitRejected=await fakeCore.runTask(READER,{operation:"search",query:"शिव",limit:0},{id:"knowledge-reader-invalid-search-limit"})
      .then(()=>false,error=>error.code==="INVALID_KNOWLEDGE_LIMIT");
    const directIdRejected=await fakeCore.runTask(READER,{operation:"get",recordId:"bad id"},{id:"knowledge-reader-invalid-id"})
      .then(()=>false,error=>error.code==="INVALID_ID");
    check("reader-enforces-result-limits-at-direct-core-boundary",
      directLimitRejected&&directSearchLimitRejected);
    check("reader-validates-record-id-at-direct-core-boundary",directIdRejected);

    const record={
      type:"shloka",
      title:"शिव ध्यान श्लोक",
      content:"करचरणकृतं वाक्कायजं कर्मजं वा।",
      language:"sa",
      tags:["शिव","ध्यान"],
      source:{kind:"primary",title:"उपलब्ध मूल पाठ",locator:"पाठ-संग्रह"},
      confidence:0.8,
      importance:5
    };
    const readOnlyProposalDenied=await engine.propose(
      record,engine.issueWriteApproval(new KnowledgeTestEventPart2("click"))
    ).then(()=>false,error=>error.code==="CAPABILITY_REQUIRED");
    check("read-only-permission-cannot-propose",readOnlyProposalDenied);

    engine.requestPermissions(new KnowledgeTestEventPart2("click"),{propose:true});
    const approval=engine.issueWriteApproval(new KnowledgeTestEventPart2("click"));
    const proposal=await engine.propose(record,approval);
    check("approved-proposal-is-persisted-as-unreviewed",
      proposal.schema===RECORD_SCHEMA&&proposal.status==="proposed"&&fakeCore.records.has(proposal.id));

    const approvalReuseRejected=await engine.propose(record,approval)
      .then(()=>false,error=>error.code==="APPROVAL_INVALID");
    check("write-approval-is-single-use",approvalReuseRejected);

    const fetched=await engine.get(proposal.id);
    check("knowledge-record-roundtrip",fetched?.id===proposal.id&&fetched.status==="proposed");
    const defaultSearch=await engine.search("शिव ध्यान");
    const proposalSearch=await engine.search("शिव ध्यान",{includeProposed:true});
    check("proposed-knowledge-hidden-from-default-search",defaultSearch.results.length===0);
    check("proposed-knowledge-requires-explicit-search-option",
      proposalSearch.results.length===1&&proposalSearch.results[0].record.status==="proposed");

    let reviewWithoutRead=false,reviewPermissionEngine=null;
    try{
      const reviewPermissionCore=createTestCore();
      reviewPermissionEngine=createBrainKnowledgeEnginePart2({core:reviewPermissionCore,host});
      await reviewPermissionEngine.initialize();
      reviewPermissionEngine.requestPermissions(
        new KnowledgeTestEventPart2("click"),{propose:true}
      );
      const reviewPermissionProposal=await reviewPermissionEngine.propose(
        record,reviewPermissionEngine.issueWriteApproval(new KnowledgeTestEventPart2("click"))
      );
      reviewWithoutRead=await reviewPermissionEngine.review(
        reviewPermissionProposal.id,"accepted",
        reviewPermissionEngine.issueWriteApproval(new KnowledgeTestEventPart2("click"))
      ).then(()=>false,error=>error.code==="CAPABILITY_REQUIRED");
    }finally{
      if(reviewPermissionEngine)await reviewPermissionEngine.dispose();
    }
    check("review-requires-separate-memory-read-permission",reviewWithoutRead);

    engine.requestPermissions(new KnowledgeTestEventPart2("click"),{review:true});
    const review=await engine.review(
      proposal.id,"accepted",
      engine.issueWriteApproval(new KnowledgeTestEventPart2("click")),
      "स्रोत की जाँच की गई"
    );
    check("review-is-separate-append-only-record",
      review.schema===REVIEW_SCHEMA&&review.targetId===proposal.id);
    const accepted=await engine.get(proposal.id);
    check("accepted-status-comes-from-review-record",
      accepted.status==="accepted"&&accepted.review.note==="स्रोत की जाँच की गई");

    // When the bounded storage scan cannot see every review record, an
    // apparently unreviewed proposal must not be misreported as proposed.
    let boundedReviewSafe=false,boundedEngine=null;
    try{
      const boundedRecords=new Map();
      const boundedCore=createTestCore({records:boundedRecords});
      const boundedHost={Event:KnowledgeTestEventPart2,Date,Math,
        crypto:{randomUUID:()=> "cccccccc-cccc-4ccc-8ccc-cccccccccccc"}};
      boundedEngine=createBrainKnowledgeEnginePart2({core:boundedCore,host:boundedHost});
      await boundedEngine.initialize();
      boundedEngine.requestPermissions(new KnowledgeTestEventPart2("click"),{read:true});
      const targetId="knowledge-bounded-review-target";
      boundedRecords.set(targetId,{
        schema:RECORD_SCHEMA,id:targetId,...normalizeKnowledgeInput(record),
        status:"proposed",createdAt:1,updatedAt:1,
        provenance:"user-approved-local-proposal"
      });
      for(let index=0;index<MAX_SCAN-1;index++){
        const id="knowledge-bounded-fill-"+String(index).padStart(4,"0");
        boundedRecords.set(id,{
          schema:RECORD_SCHEMA,id,...normalizeKnowledgeInput(record),
          status:"proposed",createdAt:2+index,updatedAt:2+index,
          provenance:"user-approved-local-proposal"
        });
      }
      boundedRecords.set("knowledge-bounded-review-record",{
        schema:REVIEW_SCHEMA,id:"knowledge-bounded-review-record",
        targetId,decision:"accepted",note:"review beyond bounded scan",
        createdAt:MAX_SCAN+1,provenance:"user-approved-knowledge-review"
      });
      const unresolved=await boundedEngine.get(targetId);
      const defaultResults=await boundedEngine.search("शिव ध्यान");
      const proposedResults=await boundedEngine.search("शिव ध्यान",{includeProposed:true});
      boundedReviewSafe=unresolved?.status==="review-unresolved"&&
        unresolved.reviewIndexComplete===false&&
        defaultResults.reviewIndexComplete===false&&
        proposedResults.reviewIndexComplete===false&&
        !proposedResults.results.some(item=>item.record.id===targetId);
    }catch(_){boundedReviewSafe=false;}
    finally{
      if(boundedEngine)try{await boundedEngine.dispose();}catch(_){}
    }
    check("bounded-review-scan-never-claims-unverified-proposal-or-acceptance",boundedReviewSafe);

    const found=await engine.search("शिव ध्यान");
    check("search-ranks-reviewed-knowledge",
      found.results.length===1&&found.results[0].record.id===proposal.id);
    const duplicateReview=await engine.review(
      proposal.id,"rejected",engine.issueWriteApproval(new KnowledgeTestEventPart2("click"))
    ).then(()=>false,error=>error.code==="KNOWLEDGE_ALREADY_REVIEWED");
    check("review-cannot-be-overwritten",duplicateReview);

    let unsafe=false;
    try{
      normalizeKnowledgeInput({...record,source:{kind:"primary",title:"unsafe",url:"javascript:alert(1)"}});
    }catch(error){unsafe=error.code==="UNSAFE_SOURCE_URL";}
    check("unsafe-source-url-rejected",unsafe);
    let secret=false;
    try{normalizeKnowledgeInput({...record,apiKey:"must-not-be-saved"});}
    catch(error){secret=error.code==="SECRET_FIELD_REJECTED";}
    check("credential-shaped-properties-rejected",secret);
    let invalidType=false;
    try{normalizeKnowledgeInput({...record,type:"executable"});}
    catch(error){invalidType=error.code==="INVALID_KNOWLEDGE_TYPE";}
    check("unknown-knowledge-type-rejected",invalidType);
    const invalidQuery=await engine.search(" ").then(()=>false,error=>error.code==="INVALID_SEARCH_QUERY");
    check("empty-search-query-rejected",invalidQuery);

    const malformedId="knowledge-malformed-import";
    fakeCore.records.set(malformedId,{
      schema:RECORD_SCHEMA,id:malformedId,type:"concept",title:"Malformed imported knowledge",
      content:{executable:"unsafe shape"},language:"en",tags:[],
      source:{kind:"unknown",title:"Unverified import"},confidence:0.5,importance:3,
      status:"proposed",createdAt:Date.now(),updatedAt:Date.now(),
      provenance:"user-approved-local-proposal"
    });
    const malformedSearch=await engine.search("malformed",{includeProposed:true});
    fakeCore.records.delete(malformedId);
    check("malformed-persisted-record-is-ignored-safely",malformedSearch.results.length===0);

    let concurrentReviewSafe=false;
    let concurrentA=null,concurrentB=null;
    try{
      const sharedRecords=new Map();
      const hostA={Event:KnowledgeTestEventPart2,Date,Math,
        crypto:{randomUUID:()=>"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}};
      const hostB={Event:KnowledgeTestEventPart2,Date,Math,
        crypto:{randomUUID:()=>"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}};
      const coreA=createTestCore({records:sharedRecords});
      const coreB=createTestCore({records:sharedRecords});
      concurrentA=createBrainKnowledgeEnginePart2({core:coreA,host:hostA});
      concurrentB=createBrainKnowledgeEnginePart2({core:coreB,host:hostB});
      await concurrentA.initialize();
      await concurrentB.initialize();
      concurrentA.requestPermissions(new KnowledgeTestEventPart2("click"),{propose:true});
      concurrentB.requestPermissions(new KnowledgeTestEventPart2("click"),{propose:true});
      const sharedProposal=await concurrentA.propose(record,
        concurrentA.issueWriteApproval(new KnowledgeTestEventPart2("click")));
      concurrentA.requestPermissions(new KnowledgeTestEventPart2("click"),{review:true});
      concurrentB.requestPermissions(new KnowledgeTestEventPart2("click"),{review:true});
      const outcomes=await Promise.allSettled([
        concurrentA.review(sharedProposal.id,"accepted",
          concurrentA.issueWriteApproval(new KnowledgeTestEventPart2("click"))),
        concurrentB.review(sharedProposal.id,"rejected",
          concurrentB.issueWriteApproval(new KnowledgeTestEventPart2("click")))
      ]);
      const completed=outcomes.filter(item=>item.status==="fulfilled");
      const alreadyReviewed=outcomes.filter(item=>
        item.status==="rejected"&&item.reason?.code==="KNOWLEDGE_ALREADY_REVIEWED");
      const reviews=[...sharedRecords.values()].filter(item=>
        item.schema===REVIEW_SCHEMA&&item.targetId===sharedProposal.id);
      concurrentReviewSafe=completed.length===1&&alreadyReviewed.length===1&&reviews.length===1;
    }catch(_){concurrentReviewSafe=false;}
    finally{
      if(concurrentA)try{await concurrentA.dispose();}catch(_){}
      if(concurrentB)try{await concurrentB.dispose();}catch(_){}
    }
    check("concurrent-review-decisions-serialize-to-one-append-only-record",concurrentReviewSafe);

    let cancellationSafe=false,cancellationEngine=null;
    try{
      let releaseList=()=>{},signalListEntered=()=>{};
      const listEntered=new Promise(resolve=>{signalListEntered=resolve;});
      const listGate=new Promise(resolve=>{releaseList=resolve;});
      const cancellationCore=createTestCore({hooks:{
        async beforeListRecords(){
          signalListEntered();
          await listGate;
        }
      }});
      cancellationEngine=createBrainKnowledgeEnginePart2({core:cancellationCore,host});
      await cancellationEngine.initialize();
      cancellationEngine.requestPermissions(new KnowledgeTestEventPart2("click"),{propose:true});
      const pendingProposal=await cancellationEngine.propose(record,
        cancellationEngine.issueWriteApproval(new KnowledgeTestEventPart2("click")));
      cancellationEngine.requestPermissions(new KnowledgeTestEventPart2("click"),{review:true});
      const reviewPromise=cancellationEngine.review(pendingProposal.id,"accepted",
        cancellationEngine.issueWriteApproval(new KnowledgeTestEventPart2("click")));
      const reviewOutcome=reviewPromise.then(()=> "completed",error=>error?.code||"failed");
      await listEntered;
      const cancelPromise=cancellationEngine.cancelActiveTasks("self-test-cancel");
      releaseList();
      const cancelledCount=await cancelPromise;
      const finalOutcome=await reviewOutcome;
      const appendedReviews=[...cancellationCore.records.values()].filter(item=>
        item.schema===REVIEW_SCHEMA&&item.targetId===pendingProposal.id);
      cancellationSafe=cancelledCount===1&&finalOutcome==="TASK_ABORTED"&&appendedReviews.length===0;
    }catch(_){cancellationSafe=false;}
    finally{
      if(cancellationEngine)try{await cancellationEngine.dispose();}catch(_){}
    }
    check("cancelled-review-does-not-append-after-pending-storage-read",cancellationSafe);

    let registrationEngine=null,registrationDisposePromise=null,registrationTriggered=false;
    const registrationCore=createTestCore({hooks:{
      afterRegisterModule(){
        if(!registrationTriggered){
          registrationTriggered=true;
          registrationDisposePromise=registrationEngine.dispose();
        }
      }
    }});
    registrationEngine=createBrainKnowledgeEnginePart2({core:registrationCore,host});
    const registrationOutcome=await registrationEngine.initialize().then(
      ()=>"ready",error=>error?.code||"failed"
    );
    if(registrationDisposePromise)await registrationDisposePromise;
    check("dispose-during-module-registration-does-not-resurrect-engine",
      registrationTriggered&&registrationOutcome==="KNOWLEDGE_ENGINE_DISPOSED"&&
      registrationEngine.diagnostics().state==="disposed"&&registrationCore.modules.size===0);
    await registrationEngine.dispose();

    let startEngine=null,startDisposePromise=null,startTriggered=false;
    const startCore=createTestCore({hooks:{
      onTaskStarted(detail){
        if(detail.moduleId===READER&&!startTriggered){
          startTriggered=true;
          startDisposePromise=startEngine.dispose();
        }
      }
    }});
    startEngine=createBrainKnowledgeEnginePart2({core:startCore,host});
    await startEngine.initialize();
    startEngine.requestPermissions(new KnowledgeTestEventPart2("click"),{read:true});
    const startOutcome=await startEngine.list().then(
      ()=>"completed",error=>error?.code||"failed"
    );
    if(startDisposePromise)await startDisposePromise;
    check("dispose-during-task-start-prevents-reader-execution",
      startTriggered&&startOutcome==="TASK_ABORTED"&&
      startEngine.diagnostics().state==="disposed"&&
      startCore.modules.size===0&&startCore.records.size===0);
    await startEngine.dispose();

    const before=engine.diagnostics();
    await engine.dispose();
    await engine.dispose();
    check("dispose-unregisters-all-modules-and-is-idempotent",
      engine.diagnostics().state==="disposed"&&fakeCore.modules.size===0&&
      before.registeredModules.reader&&before.registeredModules.proposer&&
      before.registeredModules.reviewer);
  }catch(error){
    checks.push({
      id:"knowledge-self-test-unexpected-error",
      passed:false,
      message:error?.message||String(error)
    });
  }finally{
    if(engine)try{await engine.dispose();}catch(_){}
  }
  return Object.freeze({
    module:"brain-knowledge-engine-part2",
    version:BRAIN_KNOWLEDGE_VERSION_PART2,
    status:checks.every(item=>item.passed)?"PASSED":"FAILED",
    total:checks.length,
    passed:checks.filter(item=>item.passed).length,
    failed:checks.filter(item=>!item.passed).length,
    skipped:Object.freeze([]),
    checks:Object.freeze(checks.map(item=>Object.freeze({...item})))
  });
}
