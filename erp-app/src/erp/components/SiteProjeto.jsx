import React, { useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { update, notify } from '../lib/data'
import { Card, Field, AsyncButton } from './ui'
import { Icon } from '../lib/icons'

const BUCKET = 'site-midia'
export const slugify = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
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

/** Aba "Site" do projeto: tudo que aparece no site mora no próprio projeto, sem cadastro duplicado. */
export default function SiteProjeto({ p, canEdit }) {
  const [f, setF] = useState({
    published: !!p.site_published, featured: !!p.site_featured,
    name: p.site_name || p.name || '', kind: p.site_kind || p.type || '',
    summary: p.site_summary || '', problem: p.site_problem || '', solution: p.site_solution || '', result: p.site_result || '',
    techs: p.site_techs || [], cover: p.site_cover_url || '', motion: p.site_motion_url || '',
    gallery: Array.isArray(p.site_gallery) ? p.site_gallery : [], sort: p.site_sort || 0,
  })
  const [subindo, setSubindo] = useState('')
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const refCapa = useRef(null), refMotion = useRef(null), refGal = useRef(null)

  async function subir(files, pasta, aplicar) {
    if (!files?.length) return
    setSubindo(pasta)
    try { for (const file of files) aplicar(await enviar(file, `${slugify(f.name) || p.id}/${pasta}`)) }
    catch (e) { notify(e.message, 'err') }
    setSubindo('')
  }

  async function salvar() {
    if (f.published && !f.name.trim()) return notify('Informe o nome que vai aparecer no site.', 'err')
    await update('projects', p.id, {
      site_published: f.published, site_featured: f.featured, site_slug: p.site_slug || slugify(f.name) || null,
      site_name: f.name.trim() || null, site_kind: f.kind || null, site_summary: f.summary || null, site_problem: f.problem || null,
      site_solution: f.solution || null, site_result: f.result || null, site_techs: f.techs, site_cover_url: f.cover || null,
      site_motion_url: f.motion || null, site_gallery: f.gallery, site_sort: Number(f.sort) || 0,
    })
    notify(f.published ? 'Salvo. O projeto aparece no site em até 1 minuto.' : 'Salvo. Este projeto não aparece no site.', 'ok')
  }

  const off = !canEdit
  return (
    <Card pad title={<h2>Mostrar no site</h2>}>
      <div className="stack">
        <p className="lbl">O que você preencher aqui aparece na página Projetos do site. Cliente, valor e financeiro nunca vão para o site.</p>
        <div className="row" style={{ gap: 20, flexWrap: 'wrap' }}>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" disabled={off} checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} /> <strong>Mostrar este projeto no site</strong></label>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" disabled={off} checked={f.featured} onChange={(e) => setF({ ...f, featured: e.target.checked })} /> Destaque na home</label>
          <label className="row" style={{ gap: 6 }}>Ordem <input className="in" disabled={off} type="number" style={{ width: 70 }} value={f.sort} onChange={set('sort')} /></label>
        </div>

        <div className="fields">
          <Field label="Nome no site" hint="Pode ser diferente do nome interno"><input className="in" disabled={off} value={f.name} onChange={set('name')} /></Field>
          <Field label="Tipo" hint="Ex.: Sistema de sinalização digital"><input className="in" disabled={off} value={f.kind} onChange={set('kind')} /></Field>
          <Field label="Tecnologias" hint="Separe por vírgula"><input className="in" disabled={off} value={f.techs.join(', ')} onChange={(e) => setF({ ...f, techs: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></Field>
        </div>
        <Field label="Resumo (uma ou duas frases)"><textarea className="ta" disabled={off} rows={2} value={f.summary} onChange={set('summary')} /></Field>
        <Field label="O problema do cliente"><textarea className="ta" disabled={off} rows={3} value={f.problem} onChange={set('problem')} /></Field>
        <Field label="O que a gente fez"><textarea className="ta" disabled={off} rows={3} value={f.solution} onChange={set('solution')} /></Field>
        <Field label="Resultado"><textarea className="ta" disabled={off} rows={3} value={f.result} onChange={set('result')} /></Field>

        <div className="fields">
          <Field label="Capa (imagem)">
            <div className="stack">
              {f.cover ? <img src={f.cover} alt="" style={{ width: '100%', maxHeight: 160, objectFit: 'cover', borderRadius: 6 }} /> : null}
              <input ref={refCapa} type="file" accept="image/*" hidden onChange={(e) => subir([...e.target.files], 'capa', (u) => setF((x) => ({ ...x, cover: u })))} />
              {canEdit ? <button type="button" className="btn" disabled={!!subindo} onClick={() => refCapa.current.click()}><Icon name="upload" size={13} />{subindo === 'capa' ? 'Enviando…' : f.cover ? 'Trocar capa' : 'Enviar capa'}</button> : null}
            </div>
          </Field>
          <Field label="Motion do projeto (vídeo)" hint="MP4 curto. Toca em loop, sem som, na passarela da home e na página do projeto.">
            <div className="stack">
              {f.motion ? <video src={f.motion} muted loop autoPlay playsInline style={{ width: '100%', maxHeight: 160, borderRadius: 6, background: '#000' }} /> : null}
              <input ref={refMotion} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={(e) => subir([...e.target.files], 'motion', (u) => setF((x) => ({ ...x, motion: u })))} />
              {canEdit ? (
                <div className="row">
                  <button type="button" className="btn" disabled={!!subindo} onClick={() => refMotion.current.click()}><Icon name="upload" size={13} />{subindo === 'motion' ? 'Enviando…' : f.motion ? 'Trocar vídeo' : 'Enviar vídeo'}</button>
                  {f.motion ? <button type="button" className="btn s g" onClick={() => setF({ ...f, motion: '' })}>Remover</button> : null}
                </div>
              ) : null}
            </div>
          </Field>
        </div>

        <Field label="Galeria (fotos e vídeos do projeto)">
          <div className="stack">
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              {f.gallery.map((g, i) => (
                <div key={g.url} style={{ position: 'relative', width: 120 }}>
                  {g.type === 'video' || ehVideo(g.url)
                    ? <video src={g.url} muted playsInline style={{ width: 120, height: 80, objectFit: 'cover', borderRadius: 6, background: '#000' }} />
                    : <img src={g.url} alt="" style={{ width: 120, height: 80, objectFit: 'cover', borderRadius: 6 }} />}
                  {canEdit ? <button type="button" className="btn s g" style={{ position: 'absolute', top: 4, right: 4 }} aria-label="Remover da galeria" onClick={() => setF({ ...f, gallery: f.gallery.filter((_, j) => j !== i) })}><Icon name="x" size={12} /></button> : null}
                </div>
              ))}
            </div>
            <input ref={refGal} type="file" multiple accept="image/*,video/mp4,video/webm,video/quicktime" hidden
              onChange={(e) => subir([...e.target.files], 'galeria', (u) => setF((x) => ({ ...x, gallery: [...x.gallery, { type: ehVideo(u) ? 'video' : 'image', url: u }] })))} />
            {canEdit ? <div><button type="button" className="btn" disabled={!!subindo} onClick={() => refGal.current.click()}><Icon name="plus" size={13} />{subindo === 'galeria' ? 'Enviando…' : 'Adicionar fotos ou vídeos'}</button></div> : null}
          </div>
        </Field>

        {canEdit ? <div className="row" style={{ justifyContent: 'flex-end' }}><AsyncButton className="btn p" onClick={salvar}>Salvar</AsyncButton></div> : null}
      </div>
    </Card>
  )
}
