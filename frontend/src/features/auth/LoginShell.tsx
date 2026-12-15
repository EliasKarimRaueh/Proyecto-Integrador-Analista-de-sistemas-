import type { ReactNode } from 'react'

export function LoginShell({
  title,
  help,
  children,
}: {
  title: string
  help: string
  children: ReactNode
}) {
  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="titulo-login">
        <div className="login-brand">
          <span className="brand-mark" aria-hidden="true">
            <img src="/android-chrome-192x192.png" alt="" width="40" height="40" />
          </span>
          <div>
            <h1 id="titulo-login">AvixSoft</h1>
            <p>La Nena · Pollería</p>
          </div>
        </div>

        <h2>{title}</h2>
        <p className="login-help">{help}</p>

        {children}

        <p className="login-footnote">El acceso está restringido al personal autorizado.</p>
      </section>
    </main>
  )
}
