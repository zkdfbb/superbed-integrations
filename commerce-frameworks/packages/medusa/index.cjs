'use strict';
const { AbstractFileProviderService, ModuleProvider, Modules } = require('@medusajs/framework/utils');
const { makeService } = require('./service.cjs');
module.exports=ModuleProvider(Modules.FILE,{services:[makeService(AbstractFileProviderService)]});
