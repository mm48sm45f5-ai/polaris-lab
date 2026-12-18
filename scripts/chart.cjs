'use strict'
const figure = require('../web/figure.js')
const V = require('../web/validation.js')
const research = require('../web/compact.js').daily(require('../evidence/panel.js'))
process.stdout.write(figure(V.study(research, {paths:true})))
