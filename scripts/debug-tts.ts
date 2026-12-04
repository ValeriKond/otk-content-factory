import { synthesize } from "@/lib/tts";
(async () => {
  const r = await synthesize("Проверьте контрагента в ОТК до того, как отправите предоплату.", "nPczCjzI2devNBz1zQrb");
  console.log(JSON.stringify(r));
  const r2 = await synthesize("Проверьте контрагента в ОТК до того, как отправите предоплату.", "nPczCjzI2devNBz1zQrb");
  console.log("second call cached:", r2.cached, "cost", r2.cost);
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
