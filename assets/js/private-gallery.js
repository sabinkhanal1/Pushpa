import { collection, doc, getDocsFromServer, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

// Images are split into small Firestore documents so original PNG/JPEG/WebP bytes
// can be preserved without exceeding the per-document size limit.
const PART_SIZE = 600000;
const MAX_BYTES = 5000000;
const MIME_TYPES = {webp:'image/webp',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'};
export function photoId(filename) { return filename.replace(/\.[^.]+$/, ''); }
function mimeFor(filename) {return MIME_TYPES[filename.split('.').pop()];}
export async function gitBlobSha(bytes) {
  const header = new TextEncoder().encode('blob '+bytes.byteLength+'\0');
  const blob = new Uint8Array(header.length+bytes.byteLength);
  blob.set(header);blob.set(bytes,header.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1',blob));
  return Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
}
function bytesFromBase64(data) {
  const raw=atob(data), bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return bytes;
}
function validateBytes(bytes,mime) {
  if (!bytes.length || bytes.length > MAX_BYTES) throw Error('Image size is outside the private gallery limit.');
  const raw=String.fromCharCode(...bytes.slice(0,12));
  if (mime==='image/png' && bytes[0]===137 && raw.slice(1,4)==='PNG') return;
  if (mime==='image/jpeg' && bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return;
  if (mime==='image/webp' && raw.slice(0,4)==='RIFF' && raw.slice(8,12)==='WEBP') return;
  throw Error('Image type does not match the file.');
}
// Fetch one verified part at a time instead of waiting for a large Firestore
// streaming query. Keep the SDK path for legacy IDs and unsupported networks.
async function downloadParts(db, record, user, count) {
  const project = db.app.options.projectId;
  if (!/^[a-z0-9-]+$/.test(record.id)) throw Error('Unsupported photo ID');
  const root = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(project)
    + '/databases/(default)/documents/privateGallery/' + record.id + '/parts/';
  const parts = [];
  for (let index = 0; index < count; index++) {
    if (!user.isCurrent()) throw Error('Gallery closed');
    const token = await user.account.getIdToken();
    if (!user.isCurrent()) throw Error('Gallery closed');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(root + index, {
        headers:{Authorization:'Bearer ' + token}, redirect:'error',
        signal:controller.signal, cache:'no-store', credentials:'omit'
      });
      if (!response.ok) throw Error('Image part HTTP ' + response.status);
      const {fields} = await response.json();
      parts.push({index:Number(fields.index.integerValue),data:fields.data.stringValue});
    } finally {
      clearTimeout(timer);
    }
  }
  return parts;
}
export async function readPrivatePhoto(db, record, session) {
  const p=record.data();
  // Backward compatible with any photo imported using the first gallery UI.
  if(typeof p.image==='string' && p.image.startsWith('data:image/webp;base64,')) return {...p,placement:'gallery',source:'upload'};
  if(!mimeFor(p.filename)||mimeFor(p.filename)!==p.mime||!Number.isInteger(p.partCount)||p.partCount<1||p.partCount>12) throw Error('Invalid private photo metadata.');
  let parts;
  if (session) {
    try {
      parts=await downloadParts(db,record,session,p.partCount);
    } catch (error) {
      if (!session.isCurrent()) throw error;
      // The SDK still enforces the same account's Firestore read rules.
    }
  }
  if (!parts) {
    const snapshot=await getDocsFromServer(collection(db,'privateGallery',record.id,'parts'));
    parts=snapshot.docs.map(d=>d.data()).sort((a,b)=>a.index-b.index);
  }
  if(parts.length!==p.partCount||parts.some((part,i)=>part.index!==i||typeof part.data!=='string')) throw Error('Private photo parts are incomplete.');
  const data=parts.map(part=>part.data).join('');
  const bytes=bytesFromBase64(data);
  validateBytes(bytes,p.mime);
  if(bytes.length!==p.byteLength||await gitBlobSha(bytes)!==p.gitSha) throw Error('Private photo verification failed.');
  return {...p,image:'data:'+p.mime+';base64,'+data};
}
export async function writePrivatePhoto(db,photo) {
  const mime=mimeFor(photo.filename),prefix='data:'+mime+';base64,';
  if(!/^[a-z0-9][a-z0-9-]{0,75}\.(webp|png|jpe?g)$/.test(photo.filename)||!mime||!photo.image.startsWith(prefix)) throw Error('Invalid photo filename or type.');
  const data=photo.image.slice(prefix.length), bytes=bytesFromBase64(data);
  validateBytes(bytes,mime);
  const gitSha=await gitBlobSha(bytes);
  if(photo.gitSha && gitSha!==photo.gitSha) throw Error('Original image did not match the repository.');
  const id=photoId(photo.filename),partCount=Math.ceil(data.length/PART_SIZE);
  const photoRef=doc(db,'privateGallery',id);
  const old=await getDocsFromServer(collection(db,'privateGallery',id,'parts'));
  const batch=writeBatch(db);
  for(const item of old.docs) {
    if(!/^\d+$/.test(item.id)||Number(item.id)>=partCount)batch.delete(item.ref);
  }
  batch.set(photoRef,{filename:photo.filename,caption:photo.caption,position:photo.position,placement:photo.placement,source:photo.source,mime,byteLength:bytes.length,partCount,gitSha,updatedAt:serverTimestamp()});
  for(let i=0;i<partCount;i++)batch.set(doc(photoRef,'parts',String(i)),{index:i,data:data.slice(i*PART_SIZE,(i+1)*PART_SIZE),updatedAt:serverTimestamp()});
  await batch.commit();
  // A fresh server read after each atomic write proves the stored bytes match.
  const snapshot=await getDocsFromServer(collection(db,'privateGallery',id,'parts'));
  const verified=snapshot.docs.map(d=>d.data()).sort((a,b)=>a.index-b.index);
  if(verified.length!==partCount||verified.some((p,i)=>p.index!==i)||verified.map(p=>p.data).join('')!==data)throw Error('Server verification failed after upload.');
}
export async function fetchOriginalPhoto(photo) {
  const response=await fetch('/assets/images/'+encodeURIComponent(photo.filename),{cache:'no-store',credentials:'same-origin'});
  if(!response.ok)throw Error('Could not read the original '+photo.filename);
  const mime=mimeFor(photo.filename),bytes=new Uint8Array(await response.arrayBuffer());
  validateBytes(bytes,mime);
  if(bytes.byteLength!==photo.size||await gitBlobSha(bytes)!==photo.gitSha)throw Error('Original photo bytes do not match the repository: '+photo.filename);
  const image=await new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not read photo bytes.'));reader.readAsDataURL(new Blob([bytes],{type:mime}));
  });
  return {...photo,source:'existing',image};
}
