/* One title and one sentence per page.  Actions sit on the right. */
export default function PageHeader({ title, children, actions }) {
  return (
    <header className="v3-header">
      <div className="v3-header-main"><h1>{title}</h1>{children && <p>{children}</p>}</div>
      {actions && <div className="v3-header-actions">{actions}</div>}
    </header>
  );
}
