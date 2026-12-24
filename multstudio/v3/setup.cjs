const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),zlib=require('node:zlib'),{spawnSync}=require('node:child_process');
const args=process.argv.slice(2);
const get=k=>args[args.indexOf('--'+k)+1];
const has=k=>args.includes('--'+k);
function fail(s){throw new Error(s)}
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function run(bin,...argv){return spawnSync(bin,argv,{encoding:'utf8',timeout:15000,windowsHide:true})}
function desktop(){
 if(process.platform==='win32'){
 const p=run('powershell.exe','-NoProfile','-NonInteractive','-Command',"[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Environment]::GetFolderPath('DesktopDirectory')");
 if(p.status===0&&p.stdout.trim())return p.stdout.trim();
 }
 return path.join(os.homedir(),'Desktop')
}
function detect(){
 const opts=['/Applications/Blender.app/Contents/MacOS/Blender',path.join(os.homedir(),'Applications/Blender.app/Contents/MacOS/Blender'),'blender'];
 const winDir=path.join(process.env.ProgramFiles||'C:\\Program Files','Blender Foundation');
 if(process.platform==='win32'&&fs.existsSync(winDir))for(const d of fs.readdirSync(winDir).sort().reverse())opts.unshift(path.join(winDir,d,'blender.exe'));
 function find(k,paths,arg,re){
 for(const p of has(k)?[get(k)]:paths){const r=run(p,arg);if(r.status===0&&re.test(r.stdout))return p}
 return null}
 return {blender:find('blender',opts,'--version',/^Blender 5\./m),ffmpeg:find('ffmpeg',['ffmpeg','/opt/homebrew/bin/ffmpeg','/usr/local/bin/ffmpeg'],'-version',/^ffmpeg version/m)}
}
async function install(){
 const config=detect();
 const mode=has('mode')?get('mode'):(os.totalmem()<16*1024**3||os.cpus().length<6?'lite':'full');
 if(!['lite','full'].includes(mode))fail('Укажите --mode lite или --mode full.');
 if(has('check')){console.log(JSON.stringify({mode,...config}));return}
 if(!config.blender||!config.ffmpeg)fail('Нужны '+[!config.blender&&'Blender 5.x',!config.ffmpeg&&'FFmpeg'].filter(Boolean).join(' и ')+'. Проверьте путь и повторите установку.');
 const root=has('root')?path.resolve(get('root')):path.join(desktop(),'Моя мультстудия');
 const secret=fs.readFileSync(0,'utf8').trim();
 if(!/^[A-Za-z0-9_-]{43}$/.test(secret))fail('Нужна полная команда из кабинета.');
 let b;
 if(has('package')) b=fs.readFileSync(get('package'));
 else {
 const response=await fetch('https://courses.digital-skill.ru/multstudio/v35/studio35.bin',{redirect:'error',signal:AbortSignal.timeout(90000)});
 if(!response.ok)fail('Материалы не загрузились. Повторите попытку. HTTP '+response.status);
 b=Buffer.from(await response.arrayBuffer())
 }
 if(sha(b)!=='a5b8194e705767b7a4ff2f30c98b8886c2ef1b69a170a6452c39c90fc0cfd102')fail('Файл неполный или изменился. Возьмите актуальную команду в кабинете.');
 const d=crypto.createDecipheriv('aes-256-gcm',Buffer.from(secret,'base64url'),b.subarray(0,12));
 d.setAuthTag(b.subarray(-16));
 const files=JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(b.subarray(12,-16)),d.final()]),{maxOutputLength:32*1024*1024}));
 const dirs=['Исходники','Герои','Сценарии','Проекты','Готово','Подарки','Материалы','engine'];
 const manifest='engine/manifest.json';
 const file=n=>{if(n.split('/').some(v=>!v||v==='..'||v==='.'||/[\\:\0]/.test(v)))fail('Проверьте путь.');return path.join(root,n)};
 function guard(p){if(!fs.existsSync(p))return;if(fs.lstatSync(p).isSymbolicLink())fail('Нужна обычная папка. '+p)}
 guard(root);
 if(fs.existsSync(root)&&fs.readdirSync(root).length&&!fs.existsSync(file(manifest)))fail('В папке уже есть файлы. Выберите другую папку с --root. Существующие файлы сохранены.');
 for(const n of [...dirs,...Object.keys(files),manifest,'engine/system.json']){
 let p=root;for(const seg of n.split('/')){p=path.join(p,seg);guard(p)}
 }
 const old=fs.existsSync(file(manifest))?JSON.parse(fs.readFileSync(file(manifest),'utf8')):{};
 const next={};
 files['engine/system.json']=Buffer.from(JSON.stringify({...config,mode},null,2)).toString('base64');
 for(const [n,v] of Object.entries(files)){
 const p=file(n);next[n]=sha(Buffer.from(v,'base64'));
 if(fs.existsSync(p)){const prev=sha(fs.readFileSync(p));if(prev!==next[n]&&prev!==old[n])fail('Сохраните изменённый файл отдельно перед обновлением. '+p)}
 }
 fs.mkdirSync(root,{recursive:true});
 for(const n of dirs)fs.mkdirSync(file(n),{recursive:true});
 for(const [n,v] of Object.entries(files)){
 const p=file(n);fs.mkdirSync(path.dirname(p),{recursive:true});
 if(fs.existsSync(p)&&sha(fs.readFileSync(p))===next[n])continue;
 fs.writeFileSync(p,Buffer.from(v,'base64'));
 if(sha(fs.readFileSync(p))!==next[n])fail('Ошибка записи '+n)
 }
 fs.writeFileSync(file(manifest),JSON.stringify(next,null,2));
 console.log(JSON.stringify({root,mode,installed:Object.keys(next).length,check:path.join(root,'engine','check.cjs'),start:path.join(root,'Открыть студию.html')},null,2))
}
install().catch(e=>{console.error(e.message);process.exitCode=1});
