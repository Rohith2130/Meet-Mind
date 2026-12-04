import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CompanySetup from '../pages/CompanySetup';

describe('CompanySetup Component', () => {
  const mockCompany = { name: 'Acme Technologies' };
  const mockEmployees = [
    { name: 'Rahul Sharma', email: 'rahul@acme.com', role: 'Backend Developer' },
    { name: 'Priya Reddy', email: 'priya@acme.com', role: 'Frontend Developer' },
  ];

  it('renders company name and employee list', () => {
    render(
      <CompanySetup
        company={mockCompany}
        setCompany={vi.fn()}
        employees={mockEmployees}
        setEmployees={vi.fn()}
      />
    );

    expect(screen.getByDisplayValue('Acme Technologies')).toBeInTheDocument();
    expect(screen.getByText('Rahul Sharma')).toBeInTheDocument();
    expect(screen.getByText('priya@acme.com')).toBeInTheDocument();
    expect(screen.getByText('Backend Developer')).toBeInTheDocument();
  });

  it('allows saving updated company name', () => {
    const setCompany = vi.fn();
    render(
      <CompanySetup
        company={mockCompany}
        setCompany={setCompany}
        employees={mockEmployees}
        setEmployees={vi.fn()}
      />
    );

    const input = screen.getByDisplayValue('Acme Technologies');
    fireEvent.change(input, { target: { value: 'Global Tech Corp' } });
    fireEvent.click(screen.getByRole('button', { name: /save name/i }));

    expect(setCompany).toHaveBeenCalledWith({ name: 'Global Tech Corp' });
  });

  it('opens add member modal and adds employee', () => {
    const setEmployees = vi.fn();
    render(
      <CompanySetup
        company={mockCompany}
        setCompany={vi.fn()}
        employees={mockEmployees}
        setEmployees={setEmployees}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /add member/i }));

    expect(screen.getByText('Add Team Member')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/full name/i), {
      target: { value: 'Arjun Kumar' },
    });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'arjun@acme.com' },
    });
    fireEvent.change(screen.getByLabelText(/role/i), {
      target: { value: 'Project Manager' },
    });

    const modalAddButton = screen.getAllByRole('button', { name: /add member/i }).slice(-1)[0];
    fireEvent.click(modalAddButton);

    expect(setEmployees).toHaveBeenCalledWith([
      ...mockEmployees,
      { name: 'Arjun Kumar', email: 'arjun@acme.com', role: 'Project Manager' },
    ]);
  });
});
