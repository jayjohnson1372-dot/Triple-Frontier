import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const directory = new URL('../.emulators/',import.meta.url);
mkdirSync(directory,{recursive:true});
const rules = readFileSync(new URL('../firestore.threefronts.rules',import.meta.url),'utf8');
writeFileSync(new URL('firestore.rules',directory),
  "rules_version = '2';\nservice cloud.firestore {\nmatch /databases/{database}/documents {\n" + rules + "\n}\n}\n");
writeFileSync(new URL('firebase.json',directory),JSON.stringify({
  firestore:{rules:'firestore.rules'},
  emulators:{
    auth:{host:'127.0.0.1',port:9099},firestore:{host:'127.0.0.1',port:8080},
    ui:{enabled:false},singleProjectMode:true
  }
},null,2));
