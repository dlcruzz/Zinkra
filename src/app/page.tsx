import dynamic from 'next/dynamic';
import Hero from '@/components/sections/Hero';
import Marquee from '@/components/ui/Marquee';
import ClientesMapa from '@/components/sections/ClientesMapa';
import { getProjetos } from '@/lib/site-data';

// Seções abaixo da primeira tela: o HTML já vem pronto, mas o JavaScript delas carrega à parte.
const FeaturedProjects = dynamic(() => import('@/components/sections/FeaturedProjects'));
const Intro = dynamic(() => import('@/components/sections/Intro'));
const Solutions = dynamic(() => import('@/components/sections/Solutions'));
const Process = dynamic(() => import('@/components/sections/Process'));
const TechGrid = dynamic(() => import('@/components/sections/TechGrid'));
const News = dynamic(() => import('@/components/sections/News'));
const FinalCTA = dynamic(() => import('@/components/sections/FinalCTA'));

const PALAVRAS = ['Sites', 'Landing pages', 'Sistemas', 'ERP', 'PDV', 'Financeiro', 'SaaS', 'Automação', 'Tráfego pago'];

// O que for publicado na aba Site do ERP aparece aqui em até 1 minuto
export const revalidate = 60;

export default async function Home() {
  const todos = await getProjetos();
  const destaques = todos.some((p) => p.destaque) ? todos.filter((p) => p.destaque) : todos;
  return (
    <>
      <Hero />
      <Marquee items={PALAVRAS} />
      <FeaturedProjects itens={destaques.slice(0, 6)} />
      <Intro />
      <Solutions />
      <ClientesMapa />
      <Process />
      <TechGrid />
      <News />
      <FinalCTA />
    </>
  );
}
