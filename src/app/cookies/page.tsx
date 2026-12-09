import type { Metadata } from 'next';
import Legal from '@/components/sections/Legal';
import CookiePreferences from '@/components/layout/CookiePreferences';
import { SITE } from '@/data/site';

export const metadata: Metadata = {
  title: 'Política de cookies',
  description: 'Quais cookies e armazenamento local o site da Zinkra usa, para que servem e como você pode controlá-los.',
  alternates: { canonical: '/cookies' },
};

export default function Cookies() {
  return (
    <Legal etiqueta="Legal" titulo="Política de cookies" atualizado="9 de dezembro de 2026">
      <section>
        <h2>O que são cookies</h2>
        <p>Cookies são pequenos arquivos que um site grava no seu navegador. O armazenamento local (localStorage) cumpre papel parecido: guarda uma informação simples no seu aparelho para o site lembrar de uma escolha sua.</p>
      </section>
      <section>
        <h2>O que este site usa</h2>
        <p>Hoje o site usa apenas itens necessários para funcionar, todos guardados no seu próprio navegador:</p>
        <ul>
          <li><strong>zk-theme</strong>: lembra se você escolheu o tema claro ou escuro;</li>
          <li><strong>zk-visited</strong>: marca que você já visitou o site, para a tela de abertura aparecer só na primeira vez;</li>
          <li><strong>zk-consent</strong>: guarda a sua escolha no aviso de cookies, para não perguntar de novo.</li>
        </ul>
        <p className="mt-4">Esses itens não identificam você, não são enviados para terceiros e não servem para publicidade.</p>
      </section>
      <section>
        <h2>Análise de uso (só se você aceitar)</h2>
        <p>Se você clicar em &ldquo;Aceitar&rdquo; no aviso, medimos de forma anônima como o site é usado, com uma ferramenta própria da Zinkra (sem Google Analytics nem Meta Pixel). Registramos:</p>
        <ul>
          <li>as páginas que você abriu e por quanto tempo ficou em cada uma;</li>
          <li>os botões e links em que você clicou;</li>
          <li>até onde você rolou a página;</li>
          <li>tipo de aparelho (celular, tablet ou computador) e o site de onde você veio;</li>
          <li>a sua cidade e estado aproximados, informados pela sua conexão (o endereço IP em si não é guardado).</li>
        </ul>
        <p className="mt-4">Isso fica ligado a um código aleatório que vale só enquanto a aba está aberta. Não guardamos o seu IP, nome, telefone ou e-mail nessa análise, e usamos os dados apenas para melhorar o site. Se você escolher &ldquo;Só o essencial&rdquo;, nada disso é registrado. Se você preencher o formulário de contato, o caminho que fez no site (só quando aceitou a análise) pode ser associado ao seu contato para entendermos o que você procurava.</p>
      </section>
      <section>
        <h2>O que não usamos</h2>
        <p>Não usamos cookies de publicidade, de rastreamento entre sites nem ferramentas de análise de terceiros.</p>
      </section>
      <section>
        <h2>Registros técnicos do servidor</h2>
        <p>A hospedagem do site (Vercel) pode registrar dados técnicos de acesso, como endereço IP, tipo de navegador e páginas acessadas, para segurança e desempenho. Isso é tratado conforme a nossa <a href="/privacidade">política de privacidade</a>.</p>
      </section>
      <section>
        <h2>Como controlar</h2>
        <p>Você pode apagar os itens acima a qualquer momento nas configurações do seu navegador, ou usar o botão abaixo para ver o aviso de cookies de novo. Bloquear os itens necessários não impede o uso do site, mas ele deixará de lembrar o seu tema.</p>
        <div className="mt-6"><CookiePreferences /></div>
      </section>
      <section>
        <h2>Dúvidas</h2>
        <p>Escreva para <a href={`mailto:${SITE.email}`}>{SITE.email}</a>.</p>
      </section>
    </Legal>
  );
}
