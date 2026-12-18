'use strict'
// Replay the matched report without network or account access.
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const V=require('../web/validation.js')
const source=path.resolve(process.argv[2]||path.join(__dirname,'..','raw'))
const files=['snapshot.json','digital.json'].map(k=>fs.readFileSync(path.join(source,k)))
const [day,hour]=files.map(bytes=>createHash('sha256').update(bytes).digest('hex'))
const report=V.report(...files.map(x=>JSON.parse(x)))
const output={...report,inputs:{day,hour}}
console.log(JSON.stringify(output,null,2))
