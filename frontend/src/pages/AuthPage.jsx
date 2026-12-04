import React, { useState } from 'react';
import {
  BrainCircuit,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  Building2,
  Mail,
  Briefcase,
  User,
  Sparkles,
} from 'lucide-react';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import Badge from '../components/common/Badge';
import Alert from '../components/common/Alert';
import { getInitials } from '../utils/meetingTime';

export default function AuthPage({
  company,
  employees = [],
  onAuthenticated,
}) {
  const [mode, setMode] = useState('directory'); // 'directory' | 'custom'
  const [companyName, setCompanyName] = useState(company?.name || 'Acme Technologies');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('');
  const [error, setError] = useState('');

  const handleSelectEmployee = (emp) => {
    setError('');
    onAuthenticated({
      user: {
        name: emp.name,
        email: emp.email,
        role: emp.role,
      },
      companyName: companyName.trim() || company?.name || 'Acme Technologies',
    });
  };

  const handleCustomSignIn = (e) => {
    e.preventDefault();
    setError('');

    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanRole = role.trim() || 'Team Member';
    const cleanCompany = companyName.trim() || 'Acme Technologies';

    if (!cleanName) {
      setError('Please enter your full name.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid work email address.');
      return;
    }

    onAuthenticated({
      user: {
        name: cleanName,
        email: cleanEmail,
        role: cleanRole,
      },
      companyName: cleanCompany,
    });
  };

  return (
    <div className="min-h-screen bg-surface-950 text-slate-100 flex items-center justify-center p-4 md:p-8 relative overflow-hidden">
      {/* Subtle Background Glow */}
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-brand-600/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch relative z-10">
        {/* Left Brand Panel */}
        <div className="lg:col-span-5 glass-card rounded-2xl p-6 md:p-8 flex flex-col justify-between border border-slate-800/80 bg-gradient-to-b from-surface-900/90 to-surface-950/90">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-brand-600 to-indigo-400 p-0.5 shadow-lg shadow-brand-600/30 flex items-center justify-center shrink-0">
                <div className="w-full h-full bg-surface-950 rounded-[10px] flex items-center justify-center">
                  <BrainCircuit className="w-6 h-6 text-brand-400" />
                </div>
              </div>
              <div>
                <h1 className="text-xl font-bold text-white tracking-tight">MeetMind</h1>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-400">
                  Meeting Intelligence Platform
                </span>
              </div>
            </div>

            <Badge variant="brand" size="sm" className="mb-3">
              <Sparkles className="w-3 h-3 mr-1" />
              Integrated Client Conferencing
            </Badge>

            <h2 className="text-2xl font-extrabold text-white tracking-tight leading-snug">
              Hold live meetings. Capture transcripts. Automate execution.
            </h2>
            <p className="mt-3 text-sm text-slate-400 leading-relaxed">
              Sign in to host or join live meetings inside MeetMind, record exact held-time attendance, and turn discussions into action items and absentee briefs automatically.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800/80 space-y-3 text-xs text-slate-400">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Automatic attendance &amp; held-time window tracking</span>
            </div>
            <div className="flex items-center gap-2.5">
              <UserCheck className="w-4 h-4 text-brand-400 shrink-0" />
              <span>Live speech-to-text &amp; speaker-tagged transcripts</span>
            </div>
          </div>
        </div>

        {/* Right Sign-In Card */}
        <div className="lg:col-span-7 glass-card rounded-2xl p-6 md:p-8 border border-slate-800/80">
          <div className="flex items-center justify-between gap-3 mb-6">
            <div>
              <h3 className="text-lg font-bold text-white">Sign in to Workspace</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Choose your team profile or sign in with your work credentials
              </p>
            </div>
            <div className="flex rounded-lg bg-surface-900 p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('directory');
                  setError('');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'directory'
                    ? 'bg-brand-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Team Roster
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('custom');
                  setError('');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'custom'
                    ? 'bg-brand-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Custom Sign-In
              </button>
            </div>
          </div>

          {error && (
            <Alert variant="error" className="mb-4" onClose={() => setError('')}>
              {error}
            </Alert>
          )}

          <div className="mb-5">
            <Input
              label="Organization / Workspace"
              id="auth-company"
              icon={Building2}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Acme Technologies"
            />
          </div>

          {mode === 'directory' ? (
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Continue as Team Member ({employees.length})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                {employees.map((emp) => (
                  <button
                    key={emp.email}
                    type="button"
                    onClick={() => handleSelectEmployee(emp)}
                    className="flex items-center gap-3 p-3 rounded-xl bg-surface-900/70 border border-slate-800 hover:border-brand-500/60 hover:bg-brand-600/10 text-left transition-all group cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-full bg-brand-600/20 border border-brand-500/30 text-brand-300 font-bold text-xs flex items-center justify-center shrink-0">
                      {getInitials(emp.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white truncate group-hover:text-brand-200">
                        {emp.name}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{emp.role}</div>
                      <div className="text-[10px] text-slate-500 truncate">{emp.email}</div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-brand-400 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <form onSubmit={handleCustomSignIn} className="space-y-4">
              <Input
                label="Full Name"
                id="auth-name"
                icon={User}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ananya Verma"
                required
              />
              <Input
                label="Work Email"
                id="auth-email"
                type="email"
                icon={Mail}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ananya@acme.com"
                required
              />
              <Input
                label="Role / Title"
                id="auth-role"
                icon={Briefcase}
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g. Product Manager"
              />
              <Button type="submit" variant="primary" className="w-full" icon={ArrowRight}>
                Sign In &amp; Open Workspace
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
