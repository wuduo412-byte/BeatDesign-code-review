import {lookup} from "node:dns/promises";
import {isIP} from "node:net";
import * as ip from "ipaddr.js";
import {Agent} from "undici";

// Resolve again at connection time. Use only a checked public IPv4, never a second unchecked lookup.
export async function publicTarget(host:string){
  if(!host.includes(".") || isIP(host) || !/^[a-z0-9.-]+$/i.test(host))throw Error("仅允许公网域名");
  const answers=await lookup(host,{all:true,family:4});
  if(!answers.length||answers.some(x=>ip.parse(x.address).range()!=="unicast" || /^(192\.0\.0\.|192\.88\.99\.|198\.1[89]\.)/.test(x.address)))throw Error("该域名不是公网地址");
  return answers[0].address;
}
const dispatcher=new Agent({connect:{family:4,lookup(host,_options,done){
  publicTarget(host).then(address=>done(null,address,4),()=>done(new Error("目标地址未批准"),"",4));
}}});
export function channelFetch(input:string|URL,options:RequestInit){
  const url=new URL(input);
  if(isIP(url.hostname)||url.hostname.startsWith("[")||url.protocol!=="https:"||url.username||url.password||url.port)throw Error("仅允许标准 HTTPS 地址");
  const init={...options,dispatcher,redirect:options.redirect==="manual"?"manual" as const:"error" as const};
  return fetch(input,init);
}
