import Reveal from '@/components/ui/Reveal';
import SplitText from '@/components/ui/SplitText';
import Button from '@/components/ui/Button';
import MapaClientes from './MapaClientes';
import { getClientesPorEstado } from '@/lib/site-data';
import { whatsappLink } from '@/data/site';

/** Seção "Onde estão os nossos clientes": lê a contagem por estado do banco do ERP. */
export default async function ClientesMapa() {
  const contagem = await getClientesPorEstado();
  return (
    <section id="clientes" data-theme="dark" className="relative overflow-hidden bg-bg py-24 text-fg md:py-40">
      <div className="container-x">
        <div className="mb-10 md:mb-16">
          <Reveal><p className="eyebrow mb-5">Presença no Brasil</p></Reveal>
          <SplitText text="Clientes de norte a sul." className="display text-[clamp(2.6rem,7vw,6.5rem)]" highlight={['sul.']} />
        </div>
        <MapaClientes contagem={contagem} />
        <Reveal className="mt-14 flex flex-wrap items-center gap-6 md:mt-20">
          <Button href={whatsappLink('Olá! Vi o mapa de clientes da Zinkra e quero conversar sobre um projeto.')} external size="lg">
            Colocar o meu estado no mapa
          </Button>
        </Reveal>
      </div>
    </section>
  );
}
