// Publish the immutable export only. Never stage files from the working directory.
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const owner='priince02x',accountId=257002841;
const repo=owner+'/BorrowBox',url='https://github.com/'+repo;
const bundle=path.resolve(__dirname,'..','BorrowBox.bundle');
const env={...process.env,GH_HOST:'github.com',GIT_TERMINAL_PROMPT:'0'};
const gitAuth=['-c','credential.helper=','-c','credential.https://github.com.helper=!gh auth git-credential'];
function invoke(bin,args,cwd,interactive=false,optional=false){
 const r=spawnSync(bin,args,{cwd,env,encoding:'utf8',stdio:interactive?'inherit':'pipe'});
 if(r.error)throw Error(bin==='git'?'Install Git from https://git-scm.com/ then reopen this file.':'Install GitHub CLI from https://cli.github.com/ then reopen this file.');
 if(r.status!==0){
  if(optional)return null;
  throw Error((r.stderr||'').trim()||bin+' did not complete.');
 }
 return (r.stdout||'').trim();
}
function publish(){
 if(!fs.existsSync(bundle))throw Error('Run this from the extracted release with BorrowBox.bundle beside the launcher.');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'borrowbox-publish-'));
 try{
  const work=path.join(tmp,'release');
  const git=(...args)=>invoke('git',args,work);
  const gh=(...args)=>invoke('gh',args,tmp);
  const api=endpoint=>JSON.parse(gh('api','--hostname','github.com',endpoint));
  console.log('Publishing the packaged main branch to the private repository '+repo+'.');
  invoke('git',['clone','--quiet','--branch','main','--single-branch',bundle,work],tmp);
  git('fsck','--no-dangling');
  const commit=git('rev-parse','HEAD');
  if(git('show','HEAD:package.json').indexOf('"borrowbox-campus"')<0)throw Error('Unexpected bundle.');
  if(invoke('gh',['auth','status','--hostname','github.com'],tmp,false,true)===null){
   invoke('gh',['auth','login','--hostname','github.com','--web','--git-protocol','https'],tmp,true);
  }
  const me=api('user');
  if(me.login.toLowerCase()!==owner||Number(me.id)!==accountId)throw Error('Wrong GitHub account. Select '+owner+' in GitHub CLI. No changes made.');
  const endpoint='repos/'+repo;
  let remote=invoke('gh',['api','--hostname','github.com',endpoint],tmp,false,true);
  if(remote===null){
   gh('repo','create',repo,'--private','--description','Campus rentals, borrowing and resale');
   remote=JSON.stringify(api(endpoint));
  }
  const metadata=JSON.parse(remote);
  if(metadata.full_name.toLowerCase()!==repo.toLowerCase()||!metadata.private||metadata.owner.id!==accountId||metadata.archived||!metadata.permissions?.push)throw Error('Expected a writable private repository owned by '+owner+'. No code pushed.');
  const refs=git(...gitAuth,'ls-remote','--refs',url+'.git');
  if(refs&&!refs.split('\n').some(line=>line.trim()===commit+'\trefs/heads/main'))throw Error('This repository already contains other work. Stopping without changing it.');
  if(!refs)git(...gitAuth,'push',url+'.git','refs/heads/main:refs/heads/main');
  const remoteHead=git(...gitAuth,'ls-remote',url+'.git','refs/heads/main').split(/\s/)[0];
  if(remoteHead!==commit)throw Error('Could not verify the uploaded commit. Check '+url);
  console.log('Verified main at '+commit+'\n'+url);
 }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})}
}
try{publish()}catch(error){console.error(error.message);process.exitCode=1}
