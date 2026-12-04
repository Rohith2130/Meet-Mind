import React, { useState } from 'react';
import {
  Building2,
  Users,
  Plus,
  Trash2,
  Mail,
  Briefcase,
  UserCheck,
  RotateCcw,
  Check,
} from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import Alert from '../components/common/Alert';

const DEMO_TEAM = [
  { name: 'Rahul Sharma', email: 'rahul@acme.com', role: 'Backend Developer' },
  { name: 'Priya Reddy', email: 'priya@acme.com', role: 'Frontend Developer' },
  { name: 'Arjun Kumar', email: 'arjun@acme.com', role: 'Project Manager' },
  { name: 'Omar Khan', email: 'omar@acme.com', role: 'QA Engineer' },
  { name: 'Elena Rodriguez', email: 'elena@acme.com', role: 'Engineering Manager' },
];

export default function CompanySetup({
  company,
  setCompany,
  employees = [],
  setEmployees,
}) {
  const [companyNameInput, setCompanyNameInput] = useState(company?.name || 'Acme Technologies');
  const [isCompanySaved, setIsCompanySaved] = useState(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newEmployee, setNewEmployee] = useState({ name: '', email: '', role: '' });
  const [formError, setFormError] = useState('');
  const [successAlert, setSuccessAlert] = useState('');

  const handleSaveCompanyName = (e) => {
    e?.preventDefault();
    if (!companyNameInput.trim()) return;
    setCompany({ ...company, name: companyNameInput.trim() });
    setIsCompanySaved(true);
    setTimeout(() => setIsCompanySaved(false), 2500);
  };

  const handleAddEmployee = (e) => {
    e.preventDefault();
    setFormError('');

    const name = newEmployee.name.trim();
    const email = newEmployee.email.trim();
    const role = newEmployee.role.trim();

    if (!name || !email || !role) {
      setFormError('All fields (name, email, and role) are required.');
      return;
    }

    if (!email.includes('@') || !email.includes('.')) {
      setFormError('Please enter a valid email address.');
      return;
    }

    // Check duplicate email
    if (employees.some((emp) => emp.email.toLowerCase() === email.toLowerCase())) {
      setFormError('An employee with this email already exists.');
      return;
    }

    const updated = [...employees, { name, email, role }];
    setEmployees(updated);
    setNewEmployee({ name: '', email: '', role: '' });
    setIsModalOpen(false);
    setSuccessAlert(`Added ${name} to team roster.`);
    setTimeout(() => setSuccessAlert(''), 3000);
  };

  const handleRemoveEmployee = (emailToRemove) => {
    const updated = employees.filter((emp) => emp.email !== emailToRemove);
    setEmployees(updated);
  };

  const handleLoadDemoTeam = () => {
    setEmployees(DEMO_TEAM);
    setCompanyNameInput('Acme Technologies');
    setCompany({ name: 'Acme Technologies' });
    setSuccessAlert('Demo engineering team loaded successfully.');
    setTimeout(() => setSuccessAlert(''), 3000);
  };

  const getRoleBadgeVariant = (role) => {
    const lower = (role || '').toLowerCase();
    if (lower.includes('backend')) return 'cyan';
    if (lower.includes('frontend')) return 'brand';
    if (lower.includes('manager') || lower.includes('pm')) return 'amber';
    if (lower.includes('qa') || lower.includes('test')) return 'emerald';
    return 'slate';
  };

  return (
    <div className="space-y-6">
      {successAlert && (
        <Alert variant="success" onClose={() => setSuccessAlert('')}>
          {successAlert}
        </Alert>
      )}

      {/* Company Name Setup */}
      <Card
        title="Organization Settings"
        subtitle="Specify company name included in meeting intelligence reports"
        icon={Building2}
      >
        <form onSubmit={handleSaveCompanyName} className="flex flex-col sm:flex-row items-end gap-3 max-w-xl">
          <Input
            label="Company Name"
            id="company-name"
            value={companyNameInput}
            onChange={(e) => setCompanyNameInput(e.target.value)}
            placeholder="e.g. Acme Technologies"
            required
            className="flex-1"
          />
          <Button
            type="submit"
            variant={isCompanySaved ? 'secondary' : 'primary'}
            icon={isCompanySaved ? Check : undefined}
            disabled={!companyNameInput.trim()}
          >
            {isCompanySaved ? 'Saved' : 'Save Name'}
          </Button>
        </form>
      </Card>

      {/* Employee Roster */}
      <Card
        title="Team Directory"
        subtitle="Employees who can attend meetings and receive absentee briefing emails"
        icon={Users}
        action={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={RotateCcw}
              onClick={handleLoadDemoTeam}
              title="Pre-populate with sample engineering roster"
            >
              Load Demo Team
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={Plus}
              onClick={() => {
                setFormError('');
                setIsModalOpen(true);
              }}
            >
              Add Member
            </Button>
          </div>
        }
      >
        {employees.length === 0 ? (
          <div className="text-center py-12 px-4 rounded-xl border border-dashed border-slate-800 bg-surface-900/30">
            <UserCheck className="w-10 h-10 text-slate-500 mx-auto mb-3" />
            <h4 className="text-sm font-semibold text-slate-300">No Employees Configured</h4>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Add your team members or click &quot;Load Demo Team&quot; to quickly populate candidates for meeting attendance.
            </p>
            <div className="mt-4 flex justify-center gap-3">
              <Button
                variant="primary"
                size="sm"
                icon={RotateCcw}
                onClick={handleLoadDemoTeam}
              >
                Load Demo Team
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800/80">
                <tr>
                  <th className="py-3 px-3 font-semibold">Employee</th>
                  <th className="py-3 px-3 font-semibold">Email Address</th>
                  <th className="py-3 px-3 font-semibold">Role</th>
                  <th className="py-3 px-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {employees.map((emp) => (
                  <tr key={emp.email} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-3 font-medium text-slate-100 flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-brand-500/20 text-brand-300 flex items-center justify-center font-bold text-xs">
                        {emp.name.charAt(0)}
                      </div>
                      <span>{emp.name}</span>
                    </td>
                    <td className="py-3 px-3 text-slate-400">
                      <span className="flex items-center gap-1.5 font-mono text-[11px]">
                        <Mail className="w-3.5 h-3.5 text-slate-500" />
                        {emp.email}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant={getRoleBadgeVariant(emp.role)} size="sm">
                        {emp.role}
                      </Badge>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => handleRemoveEmployee(emp.email)}
                        className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-md transition-colors"
                        title={`Remove ${emp.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add Employee Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Add Team Member"
        subtitle="Add a new participant to your organization directory"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleAddEmployee}
            >
              Add Member
            </Button>
          </>
        }
      >
        <form onSubmit={handleAddEmployee} className="space-y-4">
          {formError && (
            <Alert variant="error">
              {formError}
            </Alert>
          )}

          <Input
            label="Full Name"
            id="emp-name"
            value={newEmployee.name}
            onChange={(e) => setNewEmployee({ ...newEmployee, name: e.target.value })}
            placeholder="e.g. Rahul Sharma"
            required
            autoFocus
          />

          <Input
            label="Email Address"
            id="emp-email"
            type="email"
            value={newEmployee.email}
            onChange={(e) => setNewEmployee({ ...newEmployee, email: e.target.value })}
            placeholder="e.g. rahul@acme.com"
            icon={Mail}
            required
            helperText="Absentee briefing emails will be delivered here."
          />

          <Input
            label="Role / Title"
            id="emp-role"
            value={newEmployee.role}
            onChange={(e) => setNewEmployee({ ...newEmployee, role: e.target.value })}
            placeholder="e.g. Backend Developer"
            icon={Briefcase}
            required
          />
        </form>
      </Modal>
    </div>
  );
}
