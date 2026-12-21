import React, { useState } from 'react';
import { Plus, Trash2, Edit2 } from 'lucide-react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { db, createStaffAuthAccount, emailToUserId } from '../../lib/firebase';
import { useERP } from '../../context/ERPContext';
import { Employee, Machine, UserRole } from '../../types/erp';
import { USER_ROLES, formatCurrency, todayISO } from '../../lib/defaults';
import { safeSaveDoc, safeDeleteDoc, logAudit } from '../../lib/erpService';
import {
  SectionCard,
  Modal,
  Field,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  StatusLabel,
  EmptyState,
} from '../ui';

export const EmployeesModule: React.FC = () => {
  const { employees, machines, users, profile, perms, notify } = useERP();
  const [tab, setTab] = useState<'staff' | 'machines' | 'access'>('staff');

  // Employee modal
  const [empOpen, setEmpOpen] = useState(false);
  const [editEmp, setEditEmp] = useState<Employee | null>(null);
  const [empForm, setEmpForm] = useState<Partial<Employee>>({ status: 'Active', role: 'Production Operator', joinDate: todayISO(), salary: 0 });

  // Machine modal
  const [machOpen, setMachOpen] = useState(false);
  const [editMach, setEditMach] = useState<Machine | null>(null);
  const [machForm, setMachForm] = useState<Partial<Machine>>({ status: 'Active', type: 'Digital Colour Press', hourlyRate: 0 });

  // Staff Login User ID modal
  const [userOpen, setUserOpen] = useState(false);
  const [userIdInput, setUserIdInput] = useState('');
  const [userNameInput, setUserNameInput] = useState('');
  const [userPwdInput, setUserPwdInput] = useState('');
  const [userRoleInput, setUserRoleInput] = useState<UserRole>('Sales Executive');
  const [creatingUser, setCreatingUser] = useState(false);

  const saveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empForm.name?.trim()) return;
    try {
      await safeSaveDoc('employees', editEmp?.id || null, {
        name: empForm.name.trim(),
        role: empForm.role || 'Production Operator',
        phone: empForm.phone?.trim() || '',
        email: empForm.email?.trim() || '',
        salary: Number(empForm.salary || 0),
        machineAssigned: empForm.machineAssigned?.trim() || '',
        joinDate: empForm.joinDate || todayISO(),
        status: empForm.status || 'Active',
      });
      await logAudit(editEmp ? 'Update Employee' : 'Add Employee', 'Employees', empForm.name.trim());
      notify(editEmp ? 'Employee updated.' : 'Employee added.');
      setEmpOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error');
    }
  };

  const saveMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!machForm.name?.trim()) return;
    try {
      await safeSaveDoc('machines', editMach?.id || null, {
        name: machForm.name.trim(),
        type: machForm.type || 'Digital Colour Press',
        maxSize: machForm.maxSize?.trim() || '',
        hourlyRate: Number(machForm.hourlyRate || 0),
        status: machForm.status || 'Active',
        notes: machForm.notes?.trim() || '',
      });
      await logAudit(editMach ? 'Update Machine' : 'Add Machine', 'Machines', machForm.name.trim());
      notify(editMach ? 'Machine updated.' : 'Machine added.');
      setMachOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error');
    }
  };

  const updateUserRole = async (uid: string, role: UserRole) => {
    try {
      await updateDoc(doc(db, 'users', uid), { role, updatedAt: new Date().toISOString() });
      await logAudit('Change User Role', 'Users', `Set role ${role} for user ${uid}`, uid);
      notify(`Role updated to ${role}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update role.', 'error');
    }
  };

  const toggleUserActive = async (uid: string, nextActive: boolean) => {
    try {
      await updateDoc(doc(db, 'users', uid), { active: nextActive, updatedAt: new Date().toISOString() });
      await logAudit(nextActive ? 'Activate User' : 'Deactivate User', 'Users', `${nextActive ? 'Activated' : 'Deactivated'} user ${uid}`, uid);
      notify(nextActive ? 'User account activated.' : 'User account deactivated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update status.', 'error');
    }
  };

  const handleCreateUserAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userIdInput.trim() || userPwdInput.length < 6) {
      notify('Enter a User ID and password (minimum 6 characters).', 'error');
      return;
    }
    setCreatingUser(true);
    try {
      const { uid, email } = await createStaffAuthAccount(userIdInput.trim(), userPwdInput);
      const now = new Date().toISOString();
      await setDoc(doc(db, 'users', uid), {
        uid,
        displayName: (userNameInput.trim() || userIdInput.trim()).slice(0, 120),
        email,
        role: userRoleInput,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
      await logAudit('Create User Account', 'Users', `Created User ID ${emailToUserId(email)} (${userRoleInput})`, uid);
      notify(`Created User ID "${emailToUserId(email)}" with role ${userRoleInput}.`);
      setUserOpen(false);
      setUserIdInput('');
      setUserNameInput('');
      setUserPwdInput('');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') notify('That User ID already exists.', 'error');
      else if (code === 'auth/operation-not-allowed') notify('Enable Email/Password in Firebase Console first.', 'error');
      else notify(err instanceof Error ? err.message : 'Failed to create user.', 'error');
    } finally {
      setCreatingUser(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'staff', label: `Employees (${employees.length})` },
            { id: 'machines', label: `Machines (${machines.length})` },
            { id: 'access', label: `User Roles & Access (${users.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'staff' && perms.canManageInventory && (
          <button
            onClick={() => {
              setEditEmp(null);
              setEmpForm({ status: 'Active', role: 'Production Operator', joinDate: todayISO(), salary: 0 });
              setEmpOpen(true);
            }}
            className={btnPrimaryCls}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Employee
          </button>
        )}
        {tab === 'machines' && perms.canManageInventory && (
          <button
            onClick={() => {
              setEditMach(null);
              setMachForm({ status: 'Active', type: 'Digital Colour Press', hourlyRate: 0 });
              setMachOpen(true);
            }}
            className={btnPrimaryCls}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Machine
          </button>
        )}
        {tab === 'access' && perms.canManageUsers && (
          <button
            onClick={() => {
              setUserIdInput('');
              setUserNameInput('');
              setUserPwdInput('');
              setUserRoleInput('Sales Executive');
              setUserOpen(true);
            }}
            className={btnPrimaryCls}
          >
            <Plus className="w-3.5 h-3.5" />
            Create User ID
          </button>
        )}
      </div>

      {tab === 'staff' && (
        <SectionCard title="Shop Employees & Operators">
          {employees.length === 0 ? (
            <EmptyState title="No employees added" description="Add operators, designers, and sales staff to assign jobs and track production." />
          ) : (
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                    <th className="py-2.5 pr-4">Name</th>
                    <th className="py-2.5 pr-4">Role</th>
                    <th className="py-2.5 pr-4">Assigned Machine</th>
                    <th className="py-2.5 pr-4">Phone / Email</th>
                    <th className="py-2.5 pr-4 text-right">Salary</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {employees.map((e) => (
                    <tr key={e.id}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{e.name}</td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">{e.role}</td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">{e.machineAssigned || '-'}</td>
                      <td className="py-2.5 pr-4 text-xs font-mono text-slate-600">{e.phone || '-'}</td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs">{formatCurrency(e.salary)}</td>
                      <td className="py-2.5 pr-4"><StatusLabel status={e.status} /></td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1">
                          {perms.canManageInventory && (
                            <button onClick={() => { setEditEmp(e); setEmpForm({ ...e }); setEmpOpen(true); }} className="p-1.5 text-slate-500 hover:text-slate-900 rounded">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {perms.canDelete && (
                            <button onClick={async () => { await safeDeleteDoc('employees', e.id); notify('Employee removed.'); }} className="p-1.5 text-slate-400 hover:text-red-700 rounded">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {tab === 'machines' && (
        <SectionCard title="Digital Presses & Finishing Machines">
          {machines.length === 0 ? (
            <EmptyState title="No machines configured" description="Add printing presses, cutters, and laminators for production assignment and tracking." />
          ) : (
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                    <th className="py-2.5 pr-4">Machine Name</th>
                    <th className="py-2.5 pr-4">Type</th>
                    <th className="py-2.5 pr-4">Max Size</th>
                    <th className="py-2.5 pr-4 text-right">Hourly Rate</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {machines.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{m.name}</td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">{m.type}</td>
                      <td className="py-2.5 pr-4 text-xs font-mono text-slate-600">{m.maxSize || '-'}</td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-xs">{formatCurrency(m.hourlyRate)}</td>
                      <td className="py-2.5 pr-4"><StatusLabel status={m.status} /></td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1">
                          {perms.canManageInventory && (
                            <button onClick={() => { setEditMach(m); setMachForm({ ...m }); setMachOpen(true); }} className="p-1.5 text-slate-500 hover:text-slate-900 rounded">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {perms.canDelete && (
                            <button onClick={async () => { await safeDeleteDoc('machines', m.id); notify('Machine removed.'); }} className="p-1.5 text-slate-400 hover:text-red-700 rounded">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {tab === 'access' && (
        <SectionCard title="Role-Based User Access" subtitle="Create and manage User ID logins, roles, and account approval for Digi Prints ERP.">
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                  <th className="py-2.5 pr-4">User</th>
                  <th className="py-2.5 pr-4">User ID</th>
                  <th className="py-2.5 pr-4">Role</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{u.displayName}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">{emailToUserId(u.email)}</td>
                    <td className="py-2.5 pr-4">
                      {perms.canManageUsers && u.uid !== profile?.uid ? (
                        <select
                          value={u.role}
                          onChange={(e) => updateUserRole(u.uid, e.target.value as UserRole)}
                          className="text-xs border border-slate-300 rounded px-2 py-1 bg-white"
                        >
                          {USER_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                      ) : (
                        <span className="text-xs font-medium text-slate-700">{u.role}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4"><StatusLabel status={u.active ? 'Active' : 'Pending Approval'} /></td>
                    <td className="py-2.5 text-right">
                      {perms.canManageUsers && u.uid !== profile?.uid ? (
                        <button
                          onClick={() => toggleUserActive(u.uid, !u.active)}
                          className={`text-xs font-medium hover:underline ${u.active ? 'text-amber-700' : 'text-emerald-700'}`}
                        >
                          {u.active ? 'Deactivate' : 'Approve & Activate'}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">You</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-600">
            <div><strong className="text-slate-900">Super Admin / Manager:</strong> Full operations, stock, orders, reports; only Super Admin edits settings & roles.</div>
            <div><strong className="text-slate-900">Sales Executive:</strong> Customers, quotations, job orders, cost calculator & invoices.</div>
            <div><strong className="text-slate-900">Production / Accountant:</strong> Operators log consumption & status; Accountants manage billing, payments & expenses.</div>
          </div>
        </SectionCard>
      )}

      <Modal open={empOpen} onClose={() => setEmpOpen(false)} title={editEmp ? 'Edit Employee' : 'Add Employee'} size="md">
        <form onSubmit={saveEmployee} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Full Name" required>
              <input value={empForm.name || ''} onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })} className={inputCls} required />
            </Field>
            <Field label="Role" required>
              <select value={empForm.role || 'Production Operator'} onChange={(e) => setEmpForm({ ...empForm, role: e.target.value })} className={inputCls}>
                {USER_ROLES.filter((r) => r !== 'Viewer').map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="Phone">
              <input value={empForm.phone || ''} onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Email">
              <input type="email" value={empForm.email || ''} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Monthly Salary (₹)">
              <input type="number" min="0" value={empForm.salary ?? 0} onChange={(e) => setEmpForm({ ...empForm, salary: Number(e.target.value) })} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Assigned Machine / Desk">
              <input value={empForm.machineAssigned || ''} onChange={(e) => setEmpForm({ ...empForm, machineAssigned: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Join Date">
              <input type="date" value={empForm.joinDate || todayISO()} onChange={(e) => setEmpForm({ ...empForm, joinDate: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Status">
              <select value={empForm.status || 'Active'} onChange={(e) => setEmpForm({ ...empForm, status: e.target.value as 'Active' | 'Inactive' })} className={inputCls}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEmpOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Employee</button>
          </div>
        </form>
      </Modal>

      <Modal open={machOpen} onClose={() => setMachOpen(false)} title={editMach ? 'Edit Machine' : 'Add Printing Machine'} size="md">
        <form onSubmit={saveMachine} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Machine Name" required>
              <input value={machForm.name || ''} onChange={(e) => setMachForm({ ...machForm, name: e.target.value })} className={inputCls} required />
            </Field>
            <Field label="Type" required>
              <input value={machForm.type || ''} onChange={(e) => setMachForm({ ...machForm, type: e.target.value })} className={inputCls} required />
            </Field>
            <Field label="Max Sheet Size">
              <input value={machForm.maxSize || ''} onChange={(e) => setMachForm({ ...machForm, maxSize: e.target.value })} className={inputCls} placeholder="e.g. 13 x 19 Inch" />
            </Field>
            <Field label="Hourly Rate (₹)">
              <input type="number" min="0" value={machForm.hourlyRate ?? 0} onChange={(e) => setMachForm({ ...machForm, hourlyRate: Number(e.target.value) })} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Status">
              <select value={machForm.status || 'Active'} onChange={(e) => setMachForm({ ...machForm, status: e.target.value as Machine['status'] })} className={inputCls}>
                <option value="Active">Active</option>
                <option value="Maintenance">Maintenance</option>
                <option value="Inactive">Inactive</option>
              </select>
            </Field>
          </div>
          <Field label="Notes">
            <textarea rows={2} value={machForm.notes || ''} onChange={(e) => setMachForm({ ...machForm, notes: e.target.value })} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMachOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Machine</button>
          </div>
        </form>
      </Modal>

      <Modal open={userOpen} onClose={() => setUserOpen(false)} title="Create Staff User ID" subtitle="Creates an active login with the assigned role without signing you out." size="sm">
        <form onSubmit={handleCreateUserAccount} className="space-y-4">
          <Field label="Full Name" required>
            <input value={userNameInput} onChange={(e) => setUserNameInput(e.target.value)} className={inputCls} placeholder="e.g. Ramesh Kumar" required />
          </Field>
          <Field label="User ID" required hint="Letters, numbers, dots, underscores, or hyphens.">
            <input value={userIdInput} onChange={(e) => setUserIdInput(e.target.value)} className={`${inputCls} font-mono`} placeholder="e.g. ramesh" required />
          </Field>
          <Field label="Password" required hint="Minimum 6 characters.">
            <input type="password" value={userPwdInput} onChange={(e) => setUserPwdInput(e.target.value)} className={inputCls} minLength={6} required />
          </Field>
          <Field label="Role" required>
            <select value={userRoleInput} onChange={(e) => setUserRoleInput(e.target.value as UserRole)} className={inputCls}>
              {USER_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUserOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={creatingUser} className={btnPrimaryCls}>{creatingUser ? 'Creating...' : 'Create Account'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
