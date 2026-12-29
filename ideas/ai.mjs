import { $, copy, escape, icon } from './ui.mjs';
import { promptFor } from './references.mjs';

let worker, timeout, session;
function stopWorker() {
  clearTimeout(timeout);
  worker?.terminate();
  worker=null;
}
export async function requestOnline({url,model,token},prompt,signal) {
  const endpoint=new URL(url);
  if (endpoint.protocol!=='https:' || endpoint.username||endpoint.password || endpoint.search || endpoint.hash) throw Error('请填写没有参数的 HTTPS 接口地址。');
  const response=await fetch(endpoint.href,{
    method:'POST',signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify({model,messages:[{role:'user',content:prompt}],temperature:.85,max_tokens:850})
  });
  if (!response.ok) throw Error(`接口返回 ${response.status}，请检查密钥、模型和额度。`);
  const data=await response.json();
  const result=data?.choices?.[0]?.message?.content;
  if (typeof result!=='string'||!result.trim()) throw Error('接口未返回可用的创意，请确认模型支持聊天补全。');
  return result.trim();
}
export function openAI(round,idea,modal) {
  const prompt=promptFor(round,idea);
  let controller, pending=false, partial='', timer;
  function cancel() {
    if (!pending) return;
    pending=false;controller?.abort();stopWorker();clearTimeout(timer);
  }
  modal('AI 深化',`<form id="aiForm" autocomplete="off">
    <h3>${escape(idea.title)}</h3><p>${escape(round.items.map(i=>i.word).join(' × '))}</p>
    <label>生成方式<select id="provider"><option value="local">本机 AI · Qwen2.5 1.5B</option><option value="online">在线模型 · 自备接口</option></select></label>
    <p id="localTip">使用 WebGPU 在本机生成。首次需从 jsDelivr 和 Hugging Face 等站点加载引擎与模型，约 1 GB，建议在电脑和 Wi-Fi 下使用。词组与草案在本机处理。</p>
    <div id="remote" hidden>
      <p>只向你指定的服务发送当前词组、这条参考及创作要求。模型服务可能计费。请使用信任的服务和临时限额密钥，密钥仅在本次页面内存中保留。</p>
      <label>完整接口地址<input type="url" id="endpoint" placeholder="https://…/v1/chat/completions" autocomplete="off"></label>
      <label>模型名称<input id="model" placeholder="服务商提供的模型标识" maxlength="100" autocomplete="off"></label>
      <label>API 密钥（按需填写）<input id="token" type="password" autocomplete="new-password" placeholder="不写入本地存储"></label>
      <button class="link" type="button" id="forget">清除本页的接口信息</button>
    </div>
    <p class="small" id="aiStatus" role="status"></p><div class="output" id="answer"></div>
    <div class="row end"><button type="button" class="secondary" id="prompt">复制提示词</button>
    <button type="button" class="secondary" id="copyAnswer" hidden>复制结果</button>
    <button class="primary" id="runAI">开始生成</button></div>
    </form>`,cancel);
  const mode=$('provider'), status=$('aiStatus'), out=$('answer'), submit=$('runAI');
  const remote=() => mode.value==='online';
  function sync(){
    $('remote').hidden=!remote();$('localTip').hidden=remote();
    $('model').required=$('endpoint').required=remote();
    status.textContent=!remote()&&!navigator.gpu?'此设备无法使用 WebGPU，请切换到在线模型，或复制提示词到常用 AI 工具。':'';
    submit.disabled=!remote()&&!navigator.gpu;
    submit.textContent=remote()?'发送并生成':'开始生成';
  }
  mode.onchange=sync;
  function restore(){
    $('endpoint').value=session?.url||'';
    $('model').value=session?.model||'';
    $('token').value=session?.token||'';
    mode.value=session?'online':'local'; sync();
  }
  restore();
  $('forget').onclick=()=>{session=null;restore();};
  $('prompt').onclick=()=>copy(prompt);
  $('copyAnswer').onclick=()=>copy(out.textContent);
  function busy(value) {
    pending=value; mode.disabled=value;
    for (const el of $('remote').querySelectorAll('input,button')) el.disabled=value;
    submit.textContent=value?'取消生成':'重新生成';
  }
  function complete(error=''){
    clearTimeout(timer);
    if (!pending) return;
    if(!error && !partial.trim()) error='没有收到结果，请重试。';
    busy(false);
    status.textContent=error||'已生成 · 请自行核实方案中的假设';
    $('copyAnswer').hidden=!partial.trim();
    if(error) stopWorker();
    else if(worker) {
      worker.onerror=worker.onmessage=null;
      timeout=setTimeout(stopWorker,180000);
    }
  }
  $('aiForm').onsubmit=async e=>{
    e.preventDefault();
    if(pending){ cancel();busy(false);status.textContent='已取消生成。';return; }
    partial='';out.textContent='';$('copyAnswer').hidden=true;busy(true);
    if(remote()){
      const params={url:$('endpoint').value.trim(),model:$('model').value.trim(),token:$('token').value.trim()};
      status.textContent='正在等待模型回复…';
      const current=controller=new AbortController();
      timer=setTimeout(()=>{current.abort();complete('等待超时，请检查接口或稍后重试。');},90000);
      try {
        const result=await requestOnline(params,prompt,current.signal);
        if (!pending||current!==controller) return;
        session=params;partial=out.textContent=result;complete();
      } catch(err){
        if(!current.signal.aborted)complete(err instanceof TypeError?'请求失败，请检查网络、接口地址和跨域权限。':err.message);
      }
      return;
    }
    try {
      clearTimeout(timeout);
      status.textContent='正在检查显卡并启动本机模型…';
      worker ||= new Worker(new URL('./ai-worker.mjs',import.meta.url),{type:'module'});
      worker.onerror=()=>complete('模型启动失败，请检查浏览器的 WebGPU 支持，或换用在线模型。');
      timer=setTimeout(()=>complete('本机加载超时。请检查网络和显存，或换用在线模型。'),600000);
      worker.onmessage=({data})=>{
        if (data.error) complete('模型加载或生成失败，请检查网络、显存和 WebGPU 支持，或换用在线模型。');
        else if (data.done) complete();
        else if (data.content) {status.textContent='正在本机生成…';partial+=data.content;out.textContent=partial;}
        else if (Number.isFinite(data.progress))status.textContent=`正在加载本机模型 ${data.progress}%…`;
      };
      worker.postMessage(prompt);
    } catch {complete('本机 AI 无法启动，请换用在线模型或复制提示词。');}
  };
}
