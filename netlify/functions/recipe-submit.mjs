import { randomUUID } from "node:crypto";
import { db } from "./_square.mjs";

const BUCKET = "community-recipe-images";
const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONSENT = "community-cookbook-v1";
const reply = (body, status = 200) => Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const field = (form, key) => typeof form.get(key) === "string" ? form.get(key).trim() : "";

export function parseRecipe(form) {
  const entries = {
    contributor_name: ["contributorName",120,true], contact_email: ["email",320,true],
    credit_name: ["creditName",120,true], recipe_title: ["title",180,true],
    honey_flavor: ["flavor",160,true], category: ["category",80,true],
    servings: ["servings",80,false], prep_time: ["prepTime",80,false],
    cook_time: ["cookTime",80,false], ingredients: ["ingredients",8000,true],
    instructions: ["instructions",12000,true], story: ["story",5000,false],
    comments: ["comments",5000,false],
  };
  const result = {};
  for (const [column,[key,max,required]] of Object.entries(entries)) {
    const value = field(form,key);
    if ((required && !value) || value.length > max) throw new Error("Please complete and check the length of " + key.replace(/([A-Z])/g," $1") + ".");
    result[column] = value;
  }
  if (!EMAIL.test(result.contact_email)) throw new Error("Please enter a valid contact email.");
  if (field(form,"permission") !== "yes" || field(form,"original") !== "yes") throw new Error("Please confirm originality and permission to publish.");
  return {...result, contact_email: result.contact_email.toLowerCase(), consent_at: new Date().toISOString(), consent_version: CONSENT};
}

function validSignature(bytes, type) {
  if (type === "image/jpeg") return bytes.length > 4 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  if (type === "image/png") return bytes.length > 8 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (type === "image/webp") return bytes.length > 12 && bytes.subarray(0,4).toString()==="RIFF" && bytes.subarray(8,12).toString()==="WEBP";
  return false;
}

export default async function handler(req) {
  if (req.method !== "POST") return reply({error:"POST only."},405);
  if (!req.headers.get("content-type")?.includes("multipart/form-data")) return reply({error:"Please use the recipe submission form."},415);
  if (Number(req.headers.get("content-length") || 0)>4200000) return reply({error:"Photos are too large. Please choose smaller images."},413);
  let form, recipe, images;
  try {
    form = await req.formData();
    if (field(form,"website")) return reply({submitted:true});
    const start = Number(field(form,"formStartedAt"));
    if (!Number.isFinite(start) || start < 1 || Date.now()-start < 900) throw new Error("Please take a moment to review your recipe before submitting.");
    recipe = parseRecipe(form);
    const files = form.getAll("images").filter(f => typeof f !== "string" && f.size > 0);
    if (files.length > 2) throw new Error("You can include up to two photos.");
    if (files.reduce((total,f)=>total+f.size,0)>3500000) throw new Error("Please choose smaller photos.");
    images = [];
    for (const file of files) {
      if (!TYPES.has(file.type) || file.size>2097152) throw new Error("Photos must be JPG, PNG or WebP and no more than 2 MB each after optimization.");
      const bytes = Buffer.from(await file.arrayBuffer());
      if (!validSignature(bytes,file.type)) throw new Error("One of your photos could not be recognized. Please select another.");
      images.push({bytes,type:file.type,ext:file.type==="image/jpeg"?"jpg":file.type.split("/")[1]});
    }
  } catch(error) {
    return reply({error: error.message || "Please check your recipe and try again."},400);
  }
  const id = randomUUID();
  const paths = [];
  const supa = db();
  try {
    for (const [i,image] of images.entries()) {
      const path = id+"/"+(i+1)+"-"+randomUUID()+"."+image.ext;
      const {error} = await supa.storage.from(BUCKET).upload(path,image.bytes,{contentType:image.type,upsert:false,cacheControl:"3600"});
      if (error) throw error;
      paths.push(path);
    }
    const {error} = await supa.from("community_recipe_submissions").insert({...recipe,id,image_paths:paths});
    if (error) throw error;
    return reply({submitted:true, id});
  } catch(error) {
    if (paths.length) await supa.storage.from(BUCKET).remove(paths).catch(()=>{});
    console.error("Community recipe submission could not be saved:",error.code || error.name);
    return reply({error:"Your recipe could not be saved. Your form is still here; please try again."},500);
  }
}

export const config = { rateLimit: { action:"rate_limit", aggregateBy:["ip"], windowSize:60, windowLimit:8 } };
