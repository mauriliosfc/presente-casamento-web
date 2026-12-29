import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, Gift, PaymentOrder, PublicList, ReceivedPayment, RsvpEvent, User, WeddingList } from './api';
import { formatBRL, maskBRLInput, parseBRLCents } from './format';
import { countConfirmedGuests, PublicRsvpList, RsvpManager, RsvpTokenPage } from './rsvp';
import { useToast } from './toast';
import { ImageUploadPreview, type ImagePresentation, type ImageTarget } from './image-upload';
import { SuccessRedirectModal } from './success-redirect-modal';

type ImageDialogState = {
  file: File;
  target: ImageTarget;
  onConfirm: (presentation: ImagePresentation) => Promise<void> | void;
  onCancel?: () => void;
};

function useSession() {
  const [user, setUser] = useState<User | null>(null); const [ready, setReady] = useState(false);
  useEffect(() => { api.me().then(result => setUser(result.user)).catch(() => setUser(null)).finally(() => setReady(true)); }, []);
  return { user, ready, setUser };
}
function Money({ cents }: { cents: number }) { return <>{formatBRL(cents)}</>; }
function paymentMethodLabel(payment: Pick<ReceivedPayment, 'method'|'providerPaymentMethodId'>) {
  if (payment.method === 'PIX') return 'Pix';
  const brands: Record<string, string> = { visa: 'Visa', master: 'Mastercard', mastercard: 'Mastercard', amex: 'American Express', elo: 'Elo', hipercard: 'Hipercard', diners: 'Diners Club' };
  const methodId = payment.providerPaymentMethodId?.toLowerCase();
  return `Cartão de crédito${methodId ? ` · ${brands[methodId] ?? methodId.toUpperCase()}` : ''}`;
}
function StoredImage({ listId, blob, alt, className, privateAccess = false }: { listId: string; blob: string; alt: string; className: string; privateAccess?: boolean }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    if (privateAccess) {
      setSrc('');
      api.imagePreviewUrl(listId, blob).then(url => { if (active) setSrc(url); }).catch(() => { if (active) setSrc(''); });
    } else {
      setSrc(api.imageUrl(listId, blob));
    }
    return () => { active = false; };
  }, [listId, blob, privateAccess]);
  return src ? <img className={className} src={src} alt={alt} /> : null;
}
function App() {
  const session = useSession();
  const toast = useToast();
  const logout = async () => {
    try { await api.logout(); toast.success('Você saiu da sua conta.'); }
    catch (err) { toast.error((err as Error).message); }
    finally { session.setUser(null); }
  };
  return <Routes>
    <Route path="/" element={<Home />} />
    <Route path="/entrar" element={<AuthPage mode="login" onUser={session.setUser} />} />
    <Route path="/cadastro" element={<AuthPage mode="register" onUser={session.setUser} />} />
    <Route path="/esqueci-senha" element={<ForgotPassword />} />
    <Route path="/redefinir-senha" element={<ResetPassword />} />
    <Route path="/aceitar-convite" element={<AcceptInvite />} />
    <Route path="/confirmar-presenca/:token" element={<RsvpTokenPage />} />
    <Route path="/confirmar-presenca" element={<ConfirmRsvp />} />
    <Route path="/painel" element={<Private ready={session.ready} user={session.user}><Dashboard user={session.user} onLogout={() => { void logout(); }} /></Private>} />
    <Route path="/painel/listas/:id" element={<Private ready={session.ready} user={session.user}><ListEditor /></Private>} />
    <Route path="/lista/:slug" element={<PublicPage />} />
    <Route path="/pagamento/:token" element={<PaymentStatusPage />} />
    <Route path="*" element={<main className="center"><h1>Página não encontrada</h1><Link to="/">Voltar ao início</Link></main>} />
  </Routes>;
}
function Private({ ready, user, children }: { ready: boolean; user: User | null; children: React.ReactNode }) { if (!ready) return <main className="center">Carregando…</main>; return user ? <>{children}</> : <Navigate to="/entrar" replace />; }
function Brand() { return <Link className="brand" to="/">nosso <i>sim</i></Link>; }
function Home() {
  return <><header className="topbar"><Brand /><nav><Link to="/entrar">Entrar</Link><Link className="button small" to="/cadastro">Criar minha lista</Link></nav></header><main className="hero"><div className="hero-copy"><span className="eyebrow">UM JEITO ESPECIAL DE CELEBRAR</span><h1>O começo da vida a dois, do jeito de vocês.</h1><p>Crie uma lista de presentes simbólicos, compartilhe com quem ama e acompanhe as intenções recebidas.</p><p className="disclaimer">Os convidados podem contribuir com Pix ou cartão no Mercado Pago. Os presentes são simbólicos e não há entrega de produtos físicos.</p><Link className="button" to="/cadastro">Começar minha lista <span>↗</span></Link></div><div className="hero-art"><div className="sun" /><div className="card-preview"><span>ANA & PEDRO</span><strong>Celebrar esse amor<br />junto de vocês</strong><small>14 · 11 · 2026</small><div className="flowers">✿</div></div><div className="art-caption">um dia para guardar<br />no coração</div></div></main><footer>Feito para celebrar histórias de amor.</footer></>;
}
function AuthPage({ mode, onUser }: { mode: 'login' | 'register'; onUser: (user: User) => void }) {
  const toast = useToast(); const [busy, setBusy] = useState(false); const nav = useNavigate();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); const data = new FormData(e.currentTarget);
    try { const result = mode === 'register' ? await api.register(String(data.get('name')), String(data.get('email')), String(data.get('password'))) : await api.login(String(data.get('email')), String(data.get('password'))); if (mode === 'register') toast.success('Conta criada com sucesso.'); onUser(result.user); nav('/painel'); }
    catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  }
  return <main className="auth-shell"><Brand /><section className="auth-card"><span className="eyebrow">{mode === 'register' ? 'UM NOVO CAPÍTULO' : 'BEM-VINDO DE VOLTA'}</span><h1>{mode === 'register' ? 'Criem uma lista com a cara de vocês.' : 'Acesse sua lista'}</h1><p>Organize os detalhes e compartilhe esse momento com seus convidados.</p><form onSubmit={submit}>{mode === 'register' && <label>Seu nome<input name="name" autoComplete="name" required minLength={2} /></label>}<label>E-mail<input name="email" type="email" autoComplete="email" required /></label><label>Senha<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 10 : 1} required /></label><button className="button full" disabled={busy}>{busy ? 'Aguarde…' : mode === 'register' ? 'Criar conta' : 'Entrar'}</button></form><div className="auth-links">{mode === 'login' && <Link to="/esqueci-senha">Esqueci minha senha</Link>}<span>{mode === 'login' ? 'Ainda não tem conta?' : 'Já tem conta?'} <Link to={mode === 'login' ? '/cadastro' : '/entrar'}>{mode === 'login' ? 'Criar conta' : 'Entrar'}</Link></span></div></section></main>;
}
function ForgotPassword() {
  const toast = useToast();
  async function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const email = String(new FormData(e.currentTarget).get('email')); try { await api.requestReset(email); toast.success('Se o e-mail estiver cadastrado, enviaremos um link de recuperação.'); } catch (err) { toast.error((err as Error).message); } }
  return <main className="auth-shell"><Brand /><section className="auth-card"><h1>Redefinir senha</h1><p>Informe o e-mail cadastrado para receber um link seguro.</p><form onSubmit={submit}><label>E-mail<input name="email" type="email" required /></label><button className="button full">Enviar link</button></form></section></main>;
}
function ResetPassword() {
  const [query] = useSearchParams(); const nav = useNavigate(); const toast = useToast();
  async function submit(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const password = String(new FormData(e.currentTarget).get('password')); try { await api.reset(query.get('token') ?? '', password); toast.success('Senha atualizada.', { label: 'Entrar', onClick: () => nav('/entrar') }); } catch (err) { toast.error((err as Error).message); } }
  return <main className="auth-shell"><Brand /><section className="auth-card"><h1>Escolha uma nova senha</h1><form onSubmit={submit}><label>Nova senha<input name="password" type="password" required minLength={10} /></label><button className="button full">Salvar senha</button></form></section></main>;
}
type InviteAcceptance = { type: 'accepted'; listId: string } | { type: 'session-error' } | { type: 'invite-error'; message: string };
function AcceptInvite() {
  const [query] = useSearchParams(); const token = query.get('token') ?? ''; const [message, setMessage] = useState('Validando convite…'); const [listId, setListId] = useState(''); const toast = useToast();
  const acceptanceRequest = useRef<{ token: string; promise: Promise<InviteAcceptance> } | null>(null);
  useEffect(() => {
    let active = true;
    if (!acceptanceRequest.current || acceptanceRequest.current.token !== token) {
      const promise: Promise<InviteAcceptance> = api.me().then(
        () => api.acceptInvite(token).then(
          result => ({ type: 'accepted', listId: result.listId }),
          error => ({ type: 'invite-error', message: (error as Error).message }),
        ),
        () => ({ type: 'session-error' }),
      );
      acceptanceRequest.current = { token, promise };
    }
    acceptanceRequest.current.promise.then(result => {
      if (!active) return;
      if (result.type === 'accepted') setListId(result.listId);
      else if (result.type === 'session-error') setMessage('Entre na sua conta com o e-mail que recebeu o convite e abra este link novamente.');
      else { toast.error(result.message); setMessage('Confira os dados do convite ou solicite um novo link ao casal.'); }
    });
    return () => { active = false; };
  }, [token, toast]);
  if (listId) return <SuccessRedirectModal title="Convite aceito!" message="Você agora pode ajudar a organizar esta lista de presentes." to={`/painel/listas/${encodeURIComponent(listId)}`} />;
  return <main className="center"><p>{message}</p><Link to="/entrar">Ir para entrar</Link></main>;
}
function ConfirmRsvp() {
  const [slug] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('slug') ?? '');
  useEffect(() => { window.history.replaceState({}, '', '/confirmar-presenca'); }, []);
  return <main className="auth-shell"><Brand /><section className="auth-card"><span className="eyebrow">VAMOS CELEBRAR?</span><h1>Confirmação por código</h1><p>O formato de confirmação foi atualizado. Volte à lista, informe seu e-mail e solicite um código novo para digitar na página.</p>{slug && <Link className="button full" to={`/lista/${encodeURIComponent(slug)}`}>Voltar à lista</Link>}<Link to="/">Voltar ao início</Link></section></main>;
}
function Dashboard({ user, onLogout }: { user: User | null; onLogout: () => void }) {
  const toast = useToast(); const [lists, setLists] = useState<WeddingList[]>([]); const [error, setError] = useState(''); const [listState, setListState] = useState<'loading' | 'success' | 'error'>('loading'); const [loadAttempt, setLoadAttempt] = useState(0); const [show, setShow] = useState(false); const nav = useNavigate();
  useEffect(() => {
    let active = true;
    setListState('loading');
    setError('');
    api.lists()
      .then(result => { if (active) { setLists(result); setListState('success'); } })
      .catch(err => { if (active) { setError(err.message); setListState('error'); } });
    return () => { active = false; };
  }, [loadAttempt]);
  async function create(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const f = new FormData(e.currentTarget); try { const list = await api.createList({ coupleNames: String(f.get('coupleNames')), title: String(f.get('title')), description: String(f.get('description')) }); toast.success('Lista criada.'); nav(`/painel/listas/${list.id}`); } catch (err) { toast.error((err as Error).message); } }
  return <><header className="topbar"><Brand /><nav><span className="muted">Olá, {user?.displayName}</span><button className="text-button" onClick={onLogout}>Sair</button></nav></header><main className="dashboard"><div className="section-heading"><div><span className="eyebrow">SEU ESPAÇO</span><h1>Suas listas</h1><p>Um lugar para organizar a celebração e compartilhar com os convidados.</p></div><button className="button" onClick={() => setShow(!show)}>＋ Nova lista</button></div>{listState === 'error' && <div className="notice error dashboard-error" role="alert"><span>Não foi possível carregar suas listas. {error}</span><button type="button" className="button ghost small" onClick={() => setLoadAttempt(attempt => attempt + 1)}>Tentar novamente</button></div>}{show && <form className="form-panel" onSubmit={create}><h2>Começar uma lista</h2><label>Nome do casal<input name="coupleNames" required minLength={2} placeholder="Ana e Pedro" /></label><label>Título<input name="title" required minLength={2} placeholder="Nosso casamento" /></label><label>Mensagem aos convidados<textarea name="description" rows={3} /></label><button className="button">Criar lista</button></form>}{listState === 'loading' && <p className="dashboard-loading" role="status" aria-live="polite" aria-busy="true">Carregando suas listas…</p>}{listState === 'success' && lists.length === 0 && !show && <div className="empty-card"><span className="empty-icon">✿</span><h2>A história de vocês começa aqui</h2><p>Crie a primeira lista e personalize cada detalhe.</p><button className="button" onClick={() => setShow(true)}>Criar minha lista</button></div>}{listState === 'success' && lists.length > 0 && <div className="list-grid">{lists.map(l => <button key={l.id} className="list-card" onClick={() => nav(`/painel/listas/${l.id}`)}><span className={`status ${l.status.toLowerCase()}`}>{statusLabel(l.status)}</span><h2>{l.coupleNames}</h2><p>{l.title}</p><div className="card-stats"><span>{l._count?.gifts ?? 0} presentes</span><span>{l._count?.intentions ?? 0} intenções</span></div></button>)}</div>}<div className="billing-note"><span>◇</span><p><strong>Planos e mensalidade</strong><br />A cobrança recorrente será adicionada em uma etapa futura. Nenhum pagamento é processado nesta versão.</p></div></main></>;
}
function statusLabel(status: string) { return status === 'PUBLISHED' ? 'Publicada' : status === 'ARCHIVED' ? 'Arquivada' : 'Rascunho'; }
function formatDateOnly(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
}
function ListEditor() {
  const toast = useToast(); const { id = '' } = useParams(); const [price, setPrice] = useState(formatBRL(0)); const [list, setList] = useState<WeddingList | null>(null); const [gifts, setGifts] = useState<Gift[]>([]); const [receivedPayments, setReceivedPayments] = useState<ReceivedPayment[]>([]); const [receivedTotal, setReceivedTotal] = useState(0); const [approvedReceivedCount, setApprovedReceivedCount] = useState(0); const [receivedPage, setReceivedPage] = useState(1); const [receivedLoading, setReceivedLoading] = useState(false); const [receivedError, setReceivedError] = useState(''); const [confirmedGuestCount, setConfirmedGuestCount] = useState(0); const [rsvpEvents, setRsvpEvents] = useState<RsvpEvent[]>([]); const [error, setError] = useState(''); const [tab, setTab] = useState<'gifts'|'received'|'rsvps'>('gifts'); const [invite, setInvite] = useState(''); const [settingsOpen, setSettingsOpen] = useState(false); const [inviteModalOpen, setInviteModalOpen] = useState(false); const [publishDialog, setPublishDialog] = useState(false); const [missingInviteScope, setMissingInviteScope] = useState<'NEW'|'PENDING'|null>(null); const [resumePublishScope, setResumePublishScope] = useState<'NEW'|'PENDING'|null>(null); const [archiveDialog, setArchiveDialog] = useState(false); const [publishing, setPublishing] = useState(false); const [imageDialog, setImageDialog] = useState<ImageDialogState | null>(null); const [pendingGiftImage, setPendingGiftImage] = useState<{ file: File; presentation: ImagePresentation } | null>(null);
  useEffect(() => {
    if (!settingsOpen && !inviteModalOpen && !publishDialog && !archiveDialog) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setSettingsOpen(false); setInviteModalOpen(false); setPublishDialog(false); setArchiveDialog(false); } };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [settingsOpen, inviteModalOpen, publishDialog, archiveDialog]);
  async function refreshConfirmedGuests(events: RsvpEvent[] = rsvpEvents) {
    try {
      const responses = await Promise.all(events.map(event => api.rsvpResponses(event.id)));
      setConfirmedGuestCount(countConfirmedGuests(responses));
    } catch (err) { setError((err as Error).message); }
  }
  async function loadReceived(page = receivedPage) {
    setReceivedLoading(true); setReceivedError('');
    try {
      const result = await api.payments(id, page, 50);
      setReceivedPayments(result.items); setReceivedTotal(result.total); setApprovedReceivedCount(result.approvedTotal); setReceivedPage(result.page);
    } catch (err) { setReceivedError((err as Error).message); }
    finally { setReceivedLoading(false); }
  }
  async function load() {
    try {
      const [l, giftItems, events] = await Promise.all([api.getList(id), api.gifts(id), api.rsvpEvents(id)]);
      setList(l); setGifts(giftItems); setRsvpEvents(events);
      await refreshConfirmedGuests(events);
      void loadReceived(1);
    } catch (err) { setError((err as Error).message); }
  }
  useEffect(() => { void load(); }, [id]);
  useEffect(() => {
    if (!list || rsvpEvents.length === 0) return;
    let active = true;
    let refreshing = false;
    const refresh = () => {
      if (refreshing || document.visibilityState === 'hidden') return;
      refreshing = true;
      void Promise.all(rsvpEvents.map(event => api.rsvpResponses(event.id)))
        .then(responses => { if (active) setConfirmedGuestCount(countConfirmedGuests(responses)); })
        .catch(() => { /* Keep the last confirmed count during temporary connection errors. */ })
        .finally(() => { refreshing = false; });
    };
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [list?.id, rsvpEvents]);
  async function addGift(e: FormEvent<HTMLFormElement>) { e.preventDefault(); if (imageDialog) return; const form=e.currentTarget; const f = new FormData(form); try { const priceCents = parseBRLCents(String(f.get('price'))); if (priceCents < 1) { const input = form.elements.namedItem('price') as HTMLInputElement; input.setCustomValidity('Informe um valor maior que R$ 0,00.'); input.reportValidity(); return; } const created=await api.addGift(id, { name: String(f.get('name')), description: String(f.get('description')), priceCents, sortOrder: gifts.length }); form.reset(); setPrice(formatBRL(0)); const image = pendingGiftImage; setPendingGiftImage(null); if (image) { try { await api.upload(id, image.file, created.id, image.presentation); } catch (err) { await load(); toast.error(`Presente adicionado, mas a imagem não foi salva: ${(err as Error).message}. Você pode tentar novamente na lista.`); return; } } await load(); toast.success('Presente adicionado.'); } catch (err) { toast.error((err as Error).message); } }
  async function publish(status: string, sendScope?: 'NEW'|'PENDING', sendDirectlyWithoutInvitation = false) {
    if (status === 'PUBLISHED' && sendScope && !list?.invitationUrl && !sendDirectlyWithoutInvitation) { setMissingInviteScope(sendScope); return; }
    setPublishing(true);
    let listWasPublished = false;
    try {
      const updated = await api.setListStatus(id, status);
      setList(updated);
      setArchiveDialog(false);
      listWasPublished = status === 'PUBLISHED';
      setPublishDialog(false);
      if (status === 'PUBLISHED' && sendScope) {
        const event = rsvpEvents[0];
        if (event) {
          const result = await api.sendAllRsvpGuests(event.id, sendScope);
          if (result.failed) toast.error(`Lista publicada. ${result.accepted} links aceitos e ${result.failed} falharam; confira o status dos convidados.`);
          else toast.success(`Lista publicada e ${result.accepted} links aceitos para envio.`);
        } else toast.success('Lista publicada. Nenhum RSVP foi configurado, então nenhuma mensagem foi enviada.');
      } else if (status === 'PUBLISHED') {
        toast.success('Lista publicada. A confirmação de presença permanece separada.');
      } else toast.success(status === 'ARCHIVED' ? 'Lista arquivada.' : 'Lista retirada do ar.');
      await load();
    } catch (err) { toast.error(listWasPublished ? `Lista publicada, mas não foi possível concluir o envio: ${(err as Error).message}` : (err as Error).message); }
    finally { setPublishing(false); }
  }
  async function saveDetails(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const f = new FormData(e.currentTarget); try { const date=String(f.get('weddingDate')); const updated = await api.updateList(id, { coupleNames: String(f.get('coupleNames')), title: String(f.get('title')), description: String(f.get('description')), ...(date?{weddingDate:date}:{weddingDate:null}), invitationUrl: String(f.get('invitationUrl') || '').trim() || null, invitationMessage: String(f.get('invitationMessage') || '').trim() || null, slug: String(f.get('slug')) }); setList(updated); const scopeToResume = resumePublishScope; setResumePublishScope(null); setSettingsOpen(false); toast.success('Dados da lista atualizados.'); if (scopeToResume && updated.invitationUrl) await publish('PUBLISHED', scopeToResume); } catch (err) { toast.error((err as Error).message); } }
  function openImagePreview(file: File, target: ImageTarget, onConfirm: ImageDialogState['onConfirm'], onCancel?: () => void) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { toast.error('Escolha uma imagem JPG, PNG ou WebP de até 5 MB.'); onCancel?.(); return; }
    setImageDialog({ file, target, onConfirm, onCancel });
  }
  async function uploadListCover(file?: File) { if (!file) return; openImagePreview(file, 'cover', async presentation => { await api.upload(id, file, undefined, presentation); await load(); toast.success('Imagem de capa atualizada.'); setImageDialog(null); }); }
  async function uploadGiftImage(giftId: string, file?: File) { if (!file) return; openImagePreview(file, 'gift', async presentation => { await api.upload(id, file, giftId, presentation); await load(); toast.success('Imagem do presente atualizada.'); setImageDialog(null); }); }
  async function invitePartner(e: FormEvent<HTMLFormElement>) { e.preventDefault(); try { await api.invite(id, invite); toast.success('Convite enviado.'); setInvite(''); } catch (err) { toast.error((err as Error).message); } }
  if (!list) return <main className="center">{error || 'Carregando lista…'}{error && <Link to="/painel">Voltar ao painel</Link>}</main>;
  const activeRsvp = rsvpEvents[0];
  const canSendOnPublish = Boolean(activeRsvp && activeRsvp.isOpen && activeRsvp.responseDeadline && new Date(activeRsvp.responseDeadline) > new Date());
  const publishGuestCount = activeRsvp?.invitationGuestCount ?? 0;
  const activeGiftCount = gifts.filter(gift => gift.active).length;
  const receivedPages = Math.ceil(receivedTotal / 50);
  return <>{imageDialog && <ImageUploadPreview file={imageDialog.file} target={imageDialog.target} onConfirm={imageDialog.onConfirm} onCancel={() => { imageDialog.onCancel?.(); setImageDialog(null); }} />}<header className="topbar"><Brand /><nav><Link to="/painel">← Suas listas</Link>{list.status === 'PUBLISHED' && <Link className="button small" to={`/lista/${list.slug}`} target="_blank">Ver página pública ↗</Link>}</nav></header><main className="dashboard"><div className="section-heading"><div><span className="eyebrow">PAINEL DO CASAL</span><h1>{list.coupleNames}</h1><p>{list.title} · <span className={`status ${list.status.toLowerCase()}`}>{statusLabel(list.status)}</span></p></div><div className="inline-actions"><button type="button" className="button ghost" onClick={() => setInviteModalOpen(true)}>Convidar parceiro para editar</button>{list.status !== 'ARCHIVED' && <button className="button secondary" onClick={() => list.status === 'PUBLISHED' ? void publish('DRAFT') : setPublishDialog(true)}>{list.status === 'PUBLISHED' ? 'Retirar do ar' : 'Publicar lista'}</button>}{list.status !== 'ARCHIVED' && <button className="button ghost" onClick={() => setArchiveDialog(true)}>Arquivar</button>}<button type="button" className="settings-button" aria-label="Configurações da lista" title="Configurações da lista" onClick={() => setSettingsOpen(true)}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M12 8.25a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5Z" /><path d="m19.4 13.5 1.1.85-1.5 2.6-1.3-.5a7.6 7.6 0 0 1-1.5.9l-.2 1.4h-3l-.3-1.4a7.6 7.6 0 0 1-1.5-.9l-1.3.5-1.5 2.6 1.1-.85a7 7 0 0 1 0-1.8l-1.1-.85 1.5-2.6 1.3.5a7.6 7.6 0 0 1 1.5-.9l.3-1.4h3l.2 1.4a7.6 7.6 0 0 1 1.5.9l1.3-.5 1.5 2.6-1.1.85a7 7 0 0 1 0 1.8Z" transform="translate(-2 -1)" /></svg></button></div></div>{archiveDialog && <div className="settings-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !publishing) setArchiveDialog(false); }}><section className="settings-modal invite-modal archive-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="archive-dialog-title" aria-describedby="archive-dialog-description"><div className="settings-modal-header"><div><span className="eyebrow">ARQUIVAR LISTA</span><h2 id="archive-dialog-title">Arquivar “{list.coupleNames}”?</h2></div><button type="button" className="settings-modal-close" aria-label="Fechar confirmação de arquivamento" disabled={publishing} onClick={() => setArchiveDialog(false)}>×</button></div><div className="form-panel compact"><p id="archive-dialog-description">A lista deixará de aparecer para os convidados. O link público ficará indisponível, e ninguém poderá mais ver os presentes ou confirmar presença.</p><p>Os dados, presentes e confirmações serão mantidos no painel, mas uma lista arquivada não pode ser reaberta. {list.status === "PUBLISHED" ? <>Se deseja interromper o acesso temporariamente, use <strong>Retirar do ar</strong> no painel.</> : "Se não tem certeza, cancele e mantenha a lista como está."}</p><div className="inline-actions"><button type="button" className="button ghost" disabled={publishing} onClick={() => setArchiveDialog(false)}>Cancelar</button><button type="button" className="button archive-confirm-button" disabled={publishing} onClick={() => void publish("ARCHIVED")}>{publishing ? "Arquivando…" : "Sim, arquivar lista"}</button></div></div></section></div>}{publishDialog && <div className="settings-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPublishDialog(false); }}><section className="settings-modal invite-modal" role="dialog" aria-modal="true" aria-labelledby="publish-dialog-title"><div className="settings-modal-header"><div><span className="eyebrow">PUBLICAÇÃO</span><h2 id="publish-dialog-title">{list.firstPublishedAt ? 'Publicar lista novamente' : 'Publicar lista'}</h2></div><button type="button" className="settings-modal-close" aria-label="Fechar publicação" onClick={() => setPublishDialog(false)}>×</button></div><div className="form-panel compact"><p>A página de presentes pode ser publicada sem RSVP. A confirmação e os convites por WhatsApp são opcionais e têm configuração própria.</p>{missingInviteScope && <section className="form-panel compact" role="alertdialog" aria-labelledby="missing-invitation-title"><h3 id="missing-invitation-title">URL do convite não cadastrada</h3><p>Você pode cadastrar a URL agora ou publicar enviando o link individual de RSVP diretamente.</p><div className="inline-actions"><button type="button" className="button secondary" onClick={() => { setResumePublishScope(missingInviteScope); setMissingInviteScope(null); setPublishDialog(false); setSettingsOpen(true); }}>Cadastrar URL do convite</button><button type="button" className="button" disabled={publishing || activeGiftCount === 0} onClick={() => { const scope = missingInviteScope; setMissingInviteScope(null); if (scope) void publish('PUBLISHED', scope, true); }}>Publicar e enviar link de RSVP</button><button type="button" className="button ghost" onClick={() => setMissingInviteScope(null)}>Cancelar</button></div></section>}{activeGiftCount === 0 && <p className="notice error">Cadastre pelo menos um presente ativo antes de publicar. <button type="button" className="text-button" onClick={() => { setPublishDialog(false); setTab('gifts'); }}>Ir para presentes</button></p>}{canSendOnPublish && publishGuestCount > 0 ? <><p>Há {publishGuestCount} convidados cadastrados. {list.firstPublishedAt ? 'Escolha quem deve receber o link:' : 'No primeiro envio, os links serão enviados apenas para convidados novos.'}</p>{list.firstPublishedAt ? <><button type="button" className="button full" disabled={publishing || activeGiftCount === 0} onClick={() => void publish('PUBLISHED', 'NEW')}>Publicar e enviar só para novos</button><button type="button" className="button secondary full" disabled={publishing || activeGiftCount === 0} onClick={() => void publish('PUBLISHED', 'PENDING')}>Publicar e enviar para novos e pendentes, incluindo falhas</button></> : <button type="button" className="button full" disabled={publishing || activeGiftCount === 0} onClick={() => void publish('PUBLISHED', 'NEW')}>Publicar e enviar {publishGuestCount} links</button>}</> : <p>{activeRsvp?.mode === 'OPEN' && activeRsvp.isOpen ? 'A confirmação aberta ficará disponível na página pública; não há envio em lote.' : activeRsvp ? 'A confirmação reservada precisa estar aberta e ter prazo futuro para enviar os links.' : 'Você ainda não configurou a confirmação de presença.'}</p>}<div className="inline-actions"><button type="button" className="button ghost" disabled={publishing} onClick={() => { setPublishDialog(false); setTab('rsvps'); window.setTimeout(() => document.getElementById('rsvp-manager')?.scrollIntoView({ behavior: 'smooth' }), 0); }}>Configurar confirmação</button>{!(canSendOnPublish && publishGuestCount > 0) && <button type="button" className="button secondary" disabled={publishing || activeGiftCount === 0} onClick={() => void publish('PUBLISHED')}>{publishing ? 'Publicando…' : activeRsvp?.mode === 'OPEN' ? 'Publicar lista e confirmação' : 'Publicar só a lista'}</button>}{canSendOnPublish && publishGuestCount > 0 && <button type="button" className="button ghost" disabled={publishing || activeGiftCount === 0} onClick={() => void publish('PUBLISHED')}>Publicar sem enviar agora</button>}<button type="button" className="text-button" onClick={() => setPublishDialog(false)}>Cancelar</button></div></div></section></div>}{error && <div className="notice error" role="alert">{error}</div>}{settingsOpen && <div className="settings-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { setSettingsOpen(false); setResumePublishScope(null); } }}><section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title"><div className="settings-modal-header"><div><span className="eyebrow">PERSONALIZE SUA LISTA</span><h2 id="settings-modal-title">Configurações da lista</h2></div><button type="button" className="settings-modal-close" aria-label="Fechar configurações" onClick={() => { setSettingsOpen(false); setResumePublishScope(null); }}>×</button></div><div className="settings-modal-content"><div className="editor-grid"><form className="form-panel" onSubmit={saveDetails}><h2>Detalhes da lista</h2><label>Nome do casal<input name="coupleNames" defaultValue={list.coupleNames} required minLength={2} /></label><label>Título<input name="title" defaultValue={list.title} required minLength={2} /></label><label>Mensagem aos convidados<textarea name="description" defaultValue={list.description} rows={3} /></label><label>Endereço público<input name="slug" defaultValue={list.slug} required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></label><label>Data do casamento<input name="weddingDate" type="date" defaultValue={list.weddingDate?.slice(0, 10) ?? ''} /></label><label>URL do convite<input name="invitationUrl" type="url" inputMode="url" placeholder="https://exemplo.com/convite" defaultValue={list.invitationUrl ?? ''} required={resumePublishScope !== null} maxLength={2048} /></label><label>Mensagem personalizada para o WhatsApp (opcional)<textarea name="invitationMessage" defaultValue={list.invitationMessage ?? ""} rows={8} maxLength={3500} placeholder="Deixe vazio para usar a mensagem padrão." /></label><p className="fine-print">Campos disponíveis: {"{casal}"}, {"{convidado}"}, {"{evento}"} e {"{prazo_rsvp}"}. O link individual será acrescentado automaticamente. Sem nome cadastrado, {"{convidado}"} vira “você”.</p><button className="button secondary">Salvar detalhes</button></form><section className="form-panel"><h2>Imagem de capa</h2>{list.coverBlob && <StoredImage className="cover-preview" listId={list.id} blob={list.coverBlob} alt="Capa da lista" privateAccess />}<label>Imagem de capa — JPG, PNG ou WebP até 5 MB<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { uploadListCover(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} /></label><p className="fine-print">Ideal: 2400 × 1350 px (16:9). Você verá uma prévia antes de salvar.</p></section></div></div></section></div>}{inviteModalOpen && <div className="settings-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setInviteModalOpen(false); }}><section className="settings-modal invite-modal" role="dialog" aria-modal="true" aria-labelledby="invite-modal-title"><div className="settings-modal-header"><span className="eyebrow">ACESSO COMPARTILHADO</span><button type="button" className="settings-modal-close" aria-label="Fechar convite" onClick={() => setInviteModalOpen(false)}>×</button></div><form id="invite-partner-card" className="form-panel compact" onSubmit={invitePartner}><h2 id="invite-modal-title">Convidar parceiro para editar</h2><p>Este convite por e-mail dá acesso de edição ao parceiro. Convites RSVP para convidados são enviados na aba Presenças.</p><div className="inline-form"><input aria-label="E-mail do parceiro" type="email" value={invite} onChange={e => setInvite(e.target.value)} placeholder="email@exemplo.com" required /><button className="button secondary">Enviar convite</button></div></form></section></div>}<div className="tabs"><button type="button" className={tab === 'gifts' ? 'active' : ''} onClick={() => setTab('gifts')}>Presentes <b>{gifts.length}</b></button><button type="button" className={tab === 'received' ? 'active' : ''} onClick={() => { setTab('received'); void loadReceived(1); }}>Recebidos <b title="Pagamentos aprovados">{approvedReceivedCount}</b></button><button type="button" className={tab === 'rsvps' ? 'active' : ''} onClick={() => setTab('rsvps')}>Presenças <b title="Convidados que responderam Sim, sem acompanhantes">{confirmedGuestCount}</b></button></div>{tab === 'gifts' && <div className="editor-grid"><section><h2>Presentes da lista</h2>{gifts.length === 0 ? <p className="muted">Nenhum presente cadastrado ainda.</p> : <div className="gift-admin-list">{gifts.map(g => <article className="gift-admin" key={g.id}>{g.imageBlob && <StoredImage className="gift-thumb" listId={list.id} blob={g.imageBlob} alt="" privateAccess />}<div><strong>{g.name}</strong><p>{g.description}</p><label className="file-inline">Imagem<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { uploadGiftImage(g.id, e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} /></label><span className="fine-print">Ideal: 1200 × 1200 px.</span></div><strong><Money cents={g.priceCents} /></strong><button type="button" className="text-button" onClick={async () => { try { await api.updateGift(id, g.id, { active: !g.active }); await load(); toast.success(g.active ? 'Presente desativado.' : 'Presente ativado.'); } catch (err) { toast.error((err as Error).message); } }}>{g.active ? 'Desativar' : 'Ativar'}</button></article>)}</div>}</section><form className="form-panel" onSubmit={addGift}><h2>Novo presente simbólico</h2><label>Nome<input name="name" required minLength={2} /></label><label>Descrição<textarea name="description" rows={3} /></label><label>Valor sugerido em reais<input name="price" type="text" inputMode="numeric" autoComplete="off" value={price} onChange={e => { e.currentTarget.setCustomValidity(''); setPrice(maskBRLInput(e.currentTarget.value)); }} placeholder="R$ 0,00" required /></label><label>Imagem opcional — JPG, PNG ou WebP até 5 MB<input name="image" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const input = e.currentTarget; const file = input.files?.[0]; if (file) openImagePreview(file, "gift", presentation => { setPendingGiftImage({ file, presentation }); setImageDialog(null); }, () => { input.value = ""; setPendingGiftImage(null); }); }} /></label>{pendingGiftImage && <p className="fine-print">Prévia confirmada: {pendingGiftImage.file.name}. <button type="button" className="text-button" onClick={() => setPendingGiftImage(null)}>Remover imagem</button></p>}<button className="button">Adicionar presente</button><p className="fine-print">Este valor será sugerido aos convidados; eles também poderão escolher outro valor.</p></form></div>}{tab === 'received' && <section className="form-panel received-panel"><div className="received-heading"><div><h2>Recebidos</h2><p>Pagamentos aprovados e estornados. Apenas os aprovados contam como recebidos.</p></div><button type="button" className="button secondary" onClick={() => void loadReceived()} disabled={receivedLoading}>{receivedLoading ? 'Atualizando…' : 'Atualizar'}</button></div>{receivedError && <p className="notice error" role="alert">{receivedError}<button type="button" className="text-button" onClick={() => void loadReceived()}>Tentar novamente</button></p>}{receivedLoading && receivedPayments.length === 0 ? <p className="dashboard-loading" role="status">Carregando recebidos…</p> : receivedPayments.length === 0 && !receivedError ? <p className="muted">Ainda não há pagamentos aprovados ou estornados.</p> : <div className="payment-admin-list">{receivedPayments.map(payment => <article className="guest-row payment-admin-row" key={payment.id}><div><strong>{payment.payerName}</strong>{payment.payerEmail && <p>{payment.payerEmail}</p>}<p>{payment.giftName}</p><span className="fine-print">{paymentMethodLabel(payment)} · {new Date(payment.confirmedAt ?? payment.createdAt).toLocaleString('pt-BR')}</span></div><div><strong>{formatBRL(payment.amountCents)}</strong><span className={`status payment-${payment.status.toLowerCase()}`}>{payment.status === 'APPROVED' ? 'Aprovado' : 'Estornado'}</span></div></article>)}</div>}{receivedPages > 1 && <div className="received-pagination"><button type="button" className="button ghost small" disabled={receivedPage <= 1 || receivedLoading} onClick={() => void loadReceived(receivedPage - 1)}>Anterior</button><span>Página {receivedPage} de {receivedPages} · {receivedTotal} registros</span><button type="button" className="button ghost small" disabled={receivedPage >= receivedPages || receivedLoading} onClick={() => void loadReceived(receivedPage + 1)}>Próxima</button></div>}</section>}{tab === 'rsvps' && <RsvpManager listId={id} weddingDate={list.weddingDate} listStatus={list.status} invitationUrl={list.invitationUrl} onConfigureInvitation={() => setSettingsOpen(true)} onEventsChange={events => { setRsvpEvents(events); void refreshConfirmedGuests(events); }} onResponsesChange={() => void refreshConfirmedGuests()} />}</main></>;
}
function PublicPage() {
  const { slug = '' } = useParams(); const [list, setList] = useState<PublicList | null>(null); const [error, setError] = useState(''); const [checkoutGift, setCheckoutGift] = useState<Gift | null>(null); const [giftSearch, setGiftSearch] = useState(''); const [giftSort, setGiftSort] = useState<'description-asc'|'description-desc'|'value-asc'|'value-desc'>('description-asc');
  useEffect(() => { api.publicList(slug).then(setList).catch(err => setError(err.message)); }, [slug]);
  if (error) return <main className="center"><h1>Lista indisponível</h1><p>Confira o endereço compartilhado pelo casal.</p><Link to="/">Voltar ao início</Link></main>;
  if (!list) return <main className="center">Carregando lista…</main>;
  const hasEvents = Boolean(list.rsvpEvents?.length);
  const normalizedSearch = giftSearch.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const visibleGifts = list.gifts
    .filter(gift => !normalizedSearch || `${gift.name} ${gift.description}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').includes(normalizedSearch))
    .sort((a, b) => {
      const direction = giftSort.endsWith('desc') ? -1 : 1;
      if (giftSort.startsWith('value')) return direction * (a.priceCents - b.priceCents || a.name.localeCompare(b.name, 'pt-BR'));
      return direction * (a.description || a.name).localeCompare(b.description || b.name, 'pt-BR', { sensitivity: 'base' });
    });
  return <><header className="topbar public-nav"><Brand /><span>celebrando juntos</span></header><main className="public-page">{list.coverBlob && <StoredImage className="public-cover" listId={list.id} blob={list.coverBlob} alt="" />}<section className="public-intro"><span className="eyebrow">COM MUITO AMOR</span><h1>{list.coupleNames}</h1><p>{list.description || 'Estamos muito felizes em compartilhar este momento com vocês.'}</p>{list.weddingDate && <span className="date-pill">{formatDateOnly(list.weddingDate)}</span>}</section><div className="gift-intro"><div><span className="eyebrow">UM CARINHO PARA NOSSA NOVA HISTÓRIA</span><h2>Lista de presentes</h2></div><p>Escolha um presente para contribuir com a nossa celebração. O pagamento é processado com segurança pelo Mercado Pago.</p></div><div className="public-gift-tools"><label>Buscar presente<input type="search" value={giftSearch} onChange={event => setGiftSearch(event.target.value)} placeholder="Digite o nome ou a descrição" /></label><label>Ordenar por<select value={giftSort} onChange={event => setGiftSort(event.target.value as typeof giftSort)}><option value="description-asc">Descrição (A–Z)</option><option value="description-desc">Descrição (Z–A)</option><option value="value-asc">Valor (menor para maior)</option><option value="value-desc">Valor (maior para menor)</option></select></label></div>{visibleGifts.length ? <div className="public-gifts">{visibleGifts.map(g => <article className="public-gift" key={g.id}>{g.imageBlob ? <StoredImage className="public-gift-image" listId={list.id} blob={g.imageBlob} alt="" /> : <div className="gift-placeholder">✿</div>}<div className="public-gift-content"><h3>{g.name}</h3><p>{g.description}</p><strong><Money cents={g.priceCents} /></strong><button type="button" className="button full" onClick={() => setCheckoutGift(g)}>Presentear</button></div></article>)}</div> : <p className="public-gift-empty" role="status">Nenhum presente encontrado para “{giftSearch}”.</p>}<section className="rsvp-section"><span className="eyebrow">VAMOS CELEBRAR?</span><h2>Você vem?</h2>{hasEvents ? <PublicRsvpList slug={slug} events={list.rsvpEvents!} /> : <p className="muted">A confirmação de presença não foi configurada ou está fechada.</p>}</section><p className="public-disclaimer">O status do pagamento é confirmado pelo Mercado Pago.</p></main><footer>Com carinho, Nosso Sim</footer>{checkoutGift && <PaymentCheckout slug={slug} gift={checkoutGift} onClose={() => setCheckoutGift(null)} />}</>;
}
function PaymentCheckout({ slug, gift, onClose }: { slug: string; gift: Gift; onClose: () => void }) {
  const navigate = useNavigate(); const [method, setMethod] = useState<'PIX'|'CREDIT_CARD'>('PIX'); const [amount, setAmount] = useState(formatBRL(gift.priceCents)); const [custom, setCustom] = useState(false); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setError(''); const form = new FormData(event.currentTarget); const amountCents = custom ? parseBRLCents(amount) : gift.priceCents; if (amountCents < 100) { setError('A contribuição mínima é R$ 1,00.'); return; } if (amountCents > 10_000_000) { setError('A contribuição máxima por pedido é R$ 100.000,00.'); return; } setBusy(true); try { const order = await api.createPayment(slug, { giftId: gift.id, payerName: String(form.get('payerName')), payerEmail: String(form.get('payerEmail')), method, amountCents, idempotencyKey: crypto.randomUUID() }); if (method === 'CREDIT_CARD') { if (!order.checkoutUrl) throw new Error('O checkout seguro não foi retornado pelo Mercado Pago.'); onClose(); window.location.assign(order.checkoutUrl); return; } onClose(); navigate(`/pagamento/${order.publicToken}`); } catch (err) { setError((err as Error).message); setBusy(false); } }
  return <div className="settings-modal-backdrop payment-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}><section className="settings-modal payment-modal" role="dialog" aria-modal="true" aria-labelledby="payment-title"><div className="settings-modal-header"><div><span className="eyebrow">PAGAMENTO SEGURO</span><h2 id="payment-title">Presentear com {gift.name}</h2></div><button type="button" className="settings-modal-close" aria-label="Fechar pagamento" disabled={busy} onClick={onClose}>×</button></div><form className="form-panel compact payment-form" onSubmit={submit}><p>Valor sugerido: <strong><Money cents={gift.priceCents} /></strong></p><label className="checkbox-line"><input type="checkbox" checked={custom} onChange={e => { setCustom(e.target.checked); setAmount(formatBRL(gift.priceCents)); }} /> Quero contribuir com outro valor</label>{custom && <label>Valor da contribuição<input inputMode="numeric" value={amount} onChange={e => setAmount(maskBRLInput(e.target.value))} /></label>}<label>Seu nome<input name="payerName" required minLength={2} autoComplete="name" /></label><label>E-mail<input name="payerEmail" type="email" required autoComplete="email" /></label><fieldset className="payment-methods"><legend>Forma de pagamento</legend><label><input type="radio" name="method" checked={method === 'PIX'} onChange={() => setMethod('PIX')} /> Pix pelo Mercado Pago</label><label><input type="radio" name="method" checked={method === 'CREDIT_CARD'} onChange={() => setMethod('CREDIT_CARD')} /> Cartão de crédito</label></fieldset>{method === 'CREDIT_CARD' && <p className="fine-print">Você verá no checkout do Mercado Pago as opções de parcelas, valores e eventuais juros disponíveis para seu cartão antes de confirmar.</p>}{method === 'PIX' && <p className="fine-print">O QR Code e o código Pix serão gerados para este pedido. A confirmação é automática após a notificação validada do Mercado Pago.</p>}{error && <p className="notice error" role="alert">{error}</p>}<button className="button full" disabled={busy}>{busy ? 'Preparando pagamento…' : 'Continuar para pagamento'}</button></form></section></div>;
}
function PaymentStatusPage() {
  const { token = '' } = useParams(); const [order, setOrder] = useState<PaymentOrder | null>(null); const [error, setError] = useState(''); const [copied, setCopied] = useState(false);
  useEffect(() => { let active = true; let timer = 0; const load = async () => { try { const next = await api.paymentStatus(token); if (!active) return; setOrder(next); setError(''); if (next.status === 'PENDING') timer = window.setTimeout(load, 4000); } catch (err) { if (active) setError((err as Error).message); } }; void load(); return () => { active = false; window.clearTimeout(timer); }; }, [token]);
  const label = order?.status === 'APPROVED' ? 'Pagamento aprovado' : order?.status === 'REJECTED' ? 'Pagamento recusado' : order?.status === 'CANCELLED' ? 'Pagamento cancelado' : order?.status === 'REFUNDED' ? 'Pagamento estornado' : order?.status === 'EXPIRED' ? 'Pagamento expirado' : 'Aguardando confirmação';
  const returnPath = order?.listSlug ? `/lista/${order.listSlug}` : '/';
  const returnLabel = order?.listSlug ? 'Voltar à lista de presentes' : 'Voltar ao início';
  async function copyPix() { if (!order?.pixPayload) return; await navigator.clipboard.writeText(order.pixPayload); setCopied(true); window.setTimeout(() => setCopied(false), 2200); }
  if (error && !order) return <main className="center"><h1>Não foi possível consultar o pedido</h1><p>{error}</p><Link to="/">Voltar ao início</Link></main>;
  return <><header className="topbar"><Brand /></header><main className="payment-status-page"><section className="form-panel payment-status-card"><span className="eyebrow">NOSSO SIM · PAGAMENTO</span><h1>{order ? label : 'Consultando pedido…'}</h1>{order && <><p className="payment-total">{formatBRL(order.amountCents)}</p>{order.status === 'PENDING' && <p role="status" aria-live="polite">O pagamento ainda está pendente. Esta página consulta o Mercado Pago periodicamente e será atualizada quando houver confirmação.</p>}{order.status === 'APPROVED' && <p>Recebemos sua contribuição. O casal poderá ver o pagamento no painel.</p>}{['REJECTED','CANCELLED','EXPIRED'].includes(order.status) && <p>O pagamento não foi aprovado. Você pode voltar à lista e tentar novamente.</p>}{order.method === 'PIX' && order.status === 'PENDING' && order.pixQrBase64 && <div className="pix-code"><img src={`data:image/png;base64,${order.pixQrBase64}`} alt="QR Code Pix para pagamento" /><label>Código Pix copia e cola<textarea readOnly value={order.pixPayload ?? ''} rows={4} /></label><button type="button" className="button secondary full" onClick={() => void copyPix()}>{copied ? 'Código copiado' : 'Copiar código Pix'}</button></div>}{order.status === 'PENDING' && <span className="payment-pending" role="status">● Aguardando confirmação</span>}</>}<Link className="button secondary full" to={returnPath}>{returnLabel}</Link></section></main></>;
}

export default App;
