import React, { useRef, useState } from 'react'
import { useMeta } from '../components/Shell'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useData, fetchRows, insert, update, remove, notify } from '../lib/data'
import { PageHead, Loading, ErrorBox, Badge, Modal, Field, AsyncButton, Empty, useConfirm } from '../components/ui'
import { Icon } from '../lib/icons'

const BUCKET = 'site-midia'
const VAZIO = {
  slug: '', name: '', kind: '', year: String(new Date().getFullYear()), summary: '', problem: '', solution: '', result: '',
  techs: [], cover_url: '', motion_url: '', gallery: [], concept: false, featured: false, published: false, sort: 0,
}

const slugify = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const ehVideo = (url) => /\.(mp4|webm|mov)(\?|$)/i.test(url || '')

/** Envia o arquivo para a pasta pública do site e devolve o endereço. */
async function enviar(file, pasta) {
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
  const caminho = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, file, { cacheControl: '31536000', upsert: false, contentType: file.type || undefined })
  if (error) {
    if (/exceeded|too large|payload/i.test(error.message)) throw new Error('Arquivo grande demais para o plano do Supabase. Comprima o vídeo (ideal até 50 MB) e tente de novo.')
    throw new Error(error.message)
  }
  return supabase.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl
}

export default function SiteAdmin() {
  useMeta('Site', 'Projetos do site')
  const auth = useAuth()
  const confirm = useConfirm()
  const [edit, setEdit] = useState(null)
  const pode = auth.isTotal('projetos')

  const { data, loading, error, reload } = useData(
    () => fetchRows('site_projects', { order: 'sort', ascending: true }),
    ['site_projects'],
  )

  if (loading) return <Loading />
  if (error) return <ErrorBox error={error} onRetry={reload} />

  const lista = data || []
  return (
    <div className="stack">
      <PageHead title="Site" sub="Os projetos publicados aparecem na página Projetos e na home do site. O que estiver como rascunho só você vê.">
        {pode ? <button type="button" className="btn p" onClick={() => setEdit({ ...VAZIO, sort: lista.length + 1 })}>Novo projeto</button> : null}
        <a className="btn" href="/projetos" target="_blank" rel="noreferrer">Ver no site</a>
      </PageHead>

      {!lista.length ? (
        <Empty icon="folder" action={pode ? <button type="button" className="btn p" onClick={() => setEdit({ ...VAZIO, sort: 1 })}>Adicionar o primeiro projeto</button> : null}>
          Nenhum projeto cadastrado aqui ainda. Enquanto estiver vazio, o site mostra os projetos que já vêm no código dele.
        </Empty>
      ) : (
        <div className="card tbl-wrap">
          <table className="tbl">
            <thead><tr><th style={{ width: 64 }}></th><th>Projeto</th><th>Tipo</th><th>Ano</th><th>Situação</th><th className="r">Mídias</th></tr></thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id} className="click" onClick={() => setEdit({ ...VAZIO, ...p, techs: p.techs || [], gallery: p.gallery || [] })}>
                  <td>{p.cover_url ? <img src={p.cover_url} alt="" style={{ width: 48, height: 32, objectFit: 'cover', borderRadius: 4, display: 'block' }} /> : null}</td>
                  <td><strong>{p.name}</strong>{p.featured ? <span className="lbl"> · destaque na home</span> : null}</td>
                  <td>{p.kind}</td>
                  <td className="num">{p.year}</td>
                  <td>{p.published ? <Badge kind="ok">Publicado</Badge> : <Badge>Rascunho</Badge>}{p.concept ? <span className="lbl"> · em breve</span> : null}</td>
                  <td className="r num">{(p.gallery?.length || 0) + (p.cover_url ? 1 : 0) + (p.motion_url ? 1 : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {edit ? (
        <Editor
          inicial={edit}
          pode={pode}
          onClose={() => setEdit(null)}
          onDelete={async (p) => {
            if (!(await confirm(`Apagar o projeto "${p.name}" do site?`, { ok: 'Apagar', danger: true }))) return
            await remove('site_projects', p.id); notify('Projeto apagado.', 'ok'); setEdit(null)
          }}
        />
      ) : null}
    </div>
  )
}

function Editor({ inicial, pode, onClose, onDelete }) {
  const [f, setF] = useState(inicial)
  const [subindo, setSubindo] = useState('')
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const refCapa = useRef(null), refMotion = useRef(null), refGal = useRef(null)
  const novo = !inicial.id

  async function subir(files, pasta, aplicar) {
    if (!files?.length) return
    setSubindo(pasta)
    try {
      for (const file of files) aplicar(await enviar(file, `${slugify(f.name) || 'projeto'}/${pasta}`))
    } catch (e) { notify(e.message, 'err') }
    setSubindo('')
  }

  async function salvar() {
    if (!f.name.trim()) return notify('Informe o nome do projeto.', 'err')
    const slug = slugify(f.slug || f.name)
    const corpo = {
      slug, name: f.name.trim(), kind: f.kind, year: f.year, summary: f.summary, problem: f.problem, solution: f.solution, result: f.result,
      techs: f.techs, cover_url: f.cover_url || null, motion_url: f.motion_url || null, gallery: f.gallery,
      concept: !!f.concept, featured: !!f.featured, published: !!f.published, sort: Number(f.sort) || 0,
    }
    if (novo) await insert('site_projects', corpo)
    else await update('site_projects', inicial.id, corpo)
    notify(f.published ? 'Salvo. Já está no site.' : 'Salvo como rascunho.', 'ok')
    onClose()
  }

  const rodape = (
    <>
      {!novo && pode ? <button type="button" className="btn s g" onClick={() => onDelete(inicial)}><Icon name="trash" size={13} />Apagar</button> : null}
      <span style={{ flex: 1 }} />
      <button type="button" className="btn" onClick={onClose}>Cancelar</button>
      {pode ? <AsyncButton className="btn p" onClick={salvar}>Salvar</AsyncButton> : null}
    </>
  )

  return (
    <Modal title={novo ? 'Novo projeto do site' : f.name} size="lg" onClose={onClose} footer={rodape}>
      <div className="stack">
        <div className="fields">
          <Field label="Nome do projeto"><input className="in" value={f.name} onChange={set('name')} /></Field>
          <Field label="Tipo" hint="Ex.: Sistema de sinalização digital"><input className="in" value={f.kind} onChange={set('kind')} /></Field>
          <Field label="Ano"><input className="in" value={f.year} onChange={set('year')} /></Field>
          <Field label="Tecnologias" hint="Separe por vírgula"><input className="in" value={f.techs.join(', ')} onChange={(e) => setF({ ...f, techs: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></Field>
        </div>
        <Field label="Resumo (uma ou duas frases)"><textarea className="ta" rows={2} value={f.summary} onChange={set('summary')} /></Field>
        <Field label="O problema do cliente"><textarea className="ta" rows={3} value={f.problem} onChange={set('problem')} /></Field>
        <Field label="O que a gente fez"><textarea className="ta" rows={3} value={f.solution} onChange={set('solution')} /></Field>
        <Field label="Resultado"><textarea className="ta" rows={3} value={f.result} onChange={set('result')} /></Field>

        <div className="fields">
          <Field label="Capa (imagem)">
            <div className="stack">
              {f.cover_url ? <img src={f.cover_url} alt="" style={{ width: '100%', maxHeight: 160, objectFit: 'cover', borderRadius: 6 }} /> : null}
              <input ref={refCapa} type="file" accept="image/*" hidden onChange={(e) => subir([...e.target.files], 'capa', (u) => setF((x) => ({ ...x, cover_url: u })))} />
              <button type="button" className="btn" disabled={!!subindo} onClick={() => refCapa.current.click()}><Icon name="upload" size={13} />{subindo === 'capa' ? 'Enviando…' : f.cover_url ? 'Trocar capa' : 'Enviar capa'}</button>
            </div>
          </Field>
          <Field label="Motion do projeto (vídeo)" hint="MP4 curto. Toca em loop, sem som, na página do projeto.">
            <div className="stack">
              {f.motion_url ? <video src={f.motion_url} muted loop autoPlay playsInline style={{ width: '100%', maxHeight: 160, borderRadius: 6, background: '#000' }} /> : null}
              <input ref={refMotion} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={(e) => subir([...e.target.files], 'motion', (u) => setF((x) => ({ ...x, motion_url: u })))} />
              <div className="row">
                <button type="button" className="btn" disabled={!!subindo} onClick={() => refMotion.current.click()}><Icon name="upload" size={13} />{subindo === 'motion' ? 'Enviando…' : f.motion_url ? 'Trocar vídeo' : 'Enviar vídeo'}</button>
                {f.motion_url ? <button type="button" className="btn s g" onClick={() => setF({ ...f, motion_url: '' })}>Remover</button> : null}
              </div>
            </div>
          </Field>
        </div>

        <Field label="Galeria (fotos e vídeos)">
          <div className="stack">
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              {f.gallery.map((g, i) => (
                <div key={g.url} style={{ position: 'relative', width: 120 }}>
                  {g.type === 'video' || ehVideo(g.url)
                    ? <video src={g.url} muted playsInline style={{ width: 120, height: 80, objectFit: 'cover', borderRadius: 6, background: '#000' }} />
                    : <img src={g.url} alt="" style={{ width: 120, height: 80, objectFit: 'cover', borderRadius: 6 }} />}
                  <button type="button" className="btn s g" style={{ position: 'absolute', top: 4, right: 4 }} aria-label="Remover da galeria" onClick={() => setF({ ...f, gallery: f.gallery.filter((_, j) => j !== i) })}><Icon name="x" size={12} /></button>
                </div>
              ))}
            </div>
            <input ref={refGal} type="file" multiple accept="image/*,video/mp4,video/webm,video/quicktime" hidden
              onChange={(e) => subir([...e.target.files], 'galeria', (u) => setF((x) => ({ ...x, gallery: [...x.gallery, { type: ehVideo(u) ? 'video' : 'image', url: u }] })))} />
            <div><button type="button" className="btn" disabled={!!subindo} onClick={() => refGal.current.click()}><Icon name="plus" size={13} />{subindo === 'galeria' ? 'Enviando…' : 'Adicionar fotos ou vídeos'}</button></div>
          </div>
        </Field>

        <div className="row" style={{ gap: 20, flexWrap: 'wrap' }}>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} /> Publicado no site</label>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={f.featured} onChange={(e) => setF({ ...f, featured: e.target.checked })} /> Destaque na home</label>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={f.concept} onChange={(e) => setF({ ...f, concept: e.target.checked })} /> Projeto conceito (em breve)</label>
          <label className="row" style={{ gap: 6 }}>Ordem <input className="in" type="number" style={{ width: 70 }} value={f.sort} onChange={set('sort')} /></label>
        </div>
      </div>
    </Modal>
  )
}
