import Reveal from '@/components/ui/Reveal';
import SplitText from '@/components/ui/SplitText';
import { TechIcon } from '@/components/ui/Icons';

const TECNOLOGIAS = ['React', 'Next.js', 'TypeScript', 'Node.js', 'Supabase', 'PostgreSQL', 'Vercel', 'Tailwind CSS', 'IA'];

/** Grade de tecnologias: blocos com volume que sobem ao passar o mouse e afundam ao apertar (tudo em CSS). */
export default function TechGrid() {
  return (
    <section id="tecnologia" className="cv-auto py-24 md:py-40">
      <div className="container-x">
        <div className="mb-14 md:mb-20">
          <Reveal><p className="eyebrow mb-5">Tecnologia</p></Reveal>
          <SplitText text="Ferramentas modernas, escolhidas a dedo." className="display max-w-4xl text-[clamp(2.6rem,7vw,6.5rem)]" highlight={['modernas']} />
        </div>

        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
          {TECNOLOGIAS.map((t, i) => (
            <li
              key={t}
              className="tile-3d group relative rounded-xl border border-line bg-surface"
              style={{ ['--d' as string]: i % 2 ? '6px' : '8px' }}
            >
              <div className="relative flex h-36 flex-col items-center justify-center gap-4 text-fg/70 transition-all duration-500 group-hover:text-brand md:h-48">
                <div className="transition-transform duration-150 ease-out group-hover:scale-110">
                  <TechIcon nome={t} size={52} />
                </div>
                <span className="text-sm font-medium tracking-wide text-fg">{t === 'IA' ? 'IA e automação' : t}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
