import Link from "next/link";
import { createCharacterAction } from "../../actions";
import { IconArrowLeft } from "@/components/icons";

const IDEAS = [
  ["Щит ОТК", "Оживший щит из логотипа ОТК: бордовый щит с белой окантовкой, большие внимательные глаза, выразительный рот, короткие ручки. Иногда держит лупу. Надёжный защитник груза и денег, деловой, но дружелюбный."],
  ["Сторожевой пёс", "Овчарка в бордовом жилете с белой полосой, внимательный взгляд, уверенная стойка. Охраняет груз и предупреждает о мошенниках."],
  ["Михалыч", "Опытный дальнобойщик лет 50: седые усы, кепка, клетчатая рубашка с бордовыми акцентами. Говорит по-свойски, знает все схемы мошенников."],
];

export default function NewCharacterPage() {
  return (
    <div className="max-w-[1100px]">
      <Link href="/library" className="inline-flex items-center gap-2 text-[13px] text-ink-2 hover:text-ink">
        <IconArrowLeft /> Библиотека
      </Link>
      <h1 className="mt-3 text-[28px] font-normal">Новый персонаж</h1>

      <form action={createCharacterAction} className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="card p-6">
          <label className="label" htmlFor="name">Имя</label>
          <input id="name" name="name" required className="input" placeholder="Щит ОТК" />
          <label className="label mt-5" htmlFor="description">Описание внешности и характера</label>
          <textarea
            id="description"
            name="description"
            required
            minLength={10}
            rows={6}
            className="input resize-y"
            placeholder="Как выглядит, во что одет, какой характер. Палитру (бордовый и ЧБ) завод добавит сам."
          />
          <div className="mt-6 flex items-center justify-end gap-3 border-t border-line pt-5">
            <span className="mr-auto text-[13px] text-ink-2">4 концепта ≈ 30 ₽, около минуты</span>
            <button className="btn-primary h-10 px-6">Нарисовать концепты</button>
          </div>
        </div>
        <aside className="card h-fit p-6 text-[13px]">
          <h2 className="text-[17px] font-normal">Идеи для ОТК</h2>
          <ul className="mt-3 space-y-3">
            {IDEAS.map(([n, d]) => (
              <li key={n}>
                <div className="font-medium">{n}</div>
                <div className="text-ink-2">{d}</div>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[12px] text-ink-3">Скопируйте описание в форму и поправьте под себя.</p>
        </aside>
      </form>
    </div>
  );
}
