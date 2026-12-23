import Img from './Img';

export default function PageHero({ seed, icon: Icon, eyebrow, title, subtitle, children }) {
  return (
    <header className="hero">
      <Img className="hero-img" seed={seed} w={1600} h={520} alt="" />
      <div className="hero-shade" />
      <div className="hero-body">
        <div className="hero-icon">{Icon && <Icon size={24} color="#fff" />}</div>
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          {eyebrow && <span className="hero-eyebrow">{eyebrow}</span>}
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        {children && <div className="hero-actions">{children}</div>}
      </div>
    </header>
  );
}
