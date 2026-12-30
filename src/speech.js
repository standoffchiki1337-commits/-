'use strict';
// Dedicated worker. Only public model files and the WASM runtime are downloaded.
let model
self.onmessage=async({data:{samples,small}})=>{
 try{
  if(!model){
   const {env,pipeline}=await import('/transformers.mjs')
   env.allowLocalModels=false
   env.backends.onnx.wasm.numThreads=1
   env.backends.onnx.wasm.wasmPaths={
    mjs:new URL('/ort-wasm-simd-threaded.jsep.mjs',self.location.href).href,
    wasm:'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/ort-wasm-simd-threaded.jsep.wasm'
   }
   const files=new Map()
   let last=-1
   model=await pipeline('automatic-speech-recognition',small?'Xenova/whisper-tiny':'Xenova/whisper-base',{
    device:'wasm',dtype:'q8',progress_callback:e=>{
     if(e.status!=='progress')return
     files.set(e.file,e.loaded)
     const mb=Math.round([...files.values()].reduce((a,b)=>a+b,0)/1048576)
     if(mb!==last){last=mb;self.postMessage({mb})}
    }
   })
  }
  self.postMessage({transcribing:true})
  const {chunks}=await model(samples,{language:'ru',task:'transcribe',return_timestamps:'word',chunk_length_s:small?15:25,stride_length_s:small?2:4})
  self.postMessage({chunks})
 }catch(e){self.postMessage({failed:true})}
}
