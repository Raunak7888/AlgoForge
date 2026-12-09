process.env.NODE_ENV ??= "production";
const mod = require("../dist/vercel.js");
module.exports = mod.default ?? mod;
