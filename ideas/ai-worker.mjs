// Isolate the optional model from the main thread. Starting a worker is an
// explicit user action. Termination also cancels outstanding model downloads.
let engine;
self.onmessage=async ({data:prompt})=>{
  try {
    if (!engine) {
      const { CreateMLCEngine } = await import('https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js');
      engine = await CreateMLCEngine('Qwen2.5-1.5B-Instruct-q4f32_1-MLC',{
        initProgressCallback:({progress})=>postMessage({progress:Math.floor(progress*100)})
      });
    }
    const chunks = await engine.chat.completions.create({
      messages:[{role:'user',content:prompt}],temperature:.8,max_tokens:640,stream:true
    });
    for await (const chunk of chunks) {
      const content=chunk.choices[0]?.delta.content;
      if (content) postMessage({content});
    }
    postMessage({done:true});
  } catch { postMessage({error:true}); }
};
