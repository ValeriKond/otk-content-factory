import Link from "next/link";
import { createStyleFromRefsAction } from "../../actions";
import { ReferencePicker } from "@/components/ReferencePicker";
import { IconArrowLeft } from "@/components/icons";

export default function NewStylePage() {
  return (
    <div className="max-w-[900px]">
      <Link href="/library?tab=styles" className="inline-flex items-center gap-2 text-[13px] text-ink-2 hover:text-ink">
        <IconArrowLeft /> Библиотека / Стили
      </Link>
      <h1 className="mt-3 text-[28px] font-normal">Стиль из референсов</h1>
      <form action={createStyleFromRefsAction} className="card mt-6 p-6">
        <label className="label" htmlFor="name">Название стиля / рубрики</label>
        <input id="name" name="name" required className="input" placeholder="Факт дня" />
        <label className="label mt-5" htmlFor="description">Что нравится в референсе (необязательно)</label>
        <textarea id="description" name="description" rows={3} className="input resize-y" placeholder="Резкие склейки, крупный текст словами, подсветка ключевого слова…" />
        <span className="label mt-5">Референсы — понравившиеся ролики и кадры</span>
        <ReferencePicker />
        <div className="mt-6 flex items-center justify-end gap-3 border-t border-line pt-5">
          <span className="mr-auto text-[13px] text-ink-2">Анализ ≈ 10–20 ₽, около минуты. Палитра роликов останется фирменной ОТК.</span>
          <button className="btn-primary h-10 px-6">Составить стиль</button>
        </div>
      </form>
    </div>
  );
}
