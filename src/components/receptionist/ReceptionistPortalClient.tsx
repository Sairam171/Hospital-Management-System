"use client";

import { useState } from "react";
import { Building2, CalendarCheck, Search, Stethoscope, Users } from "lucide-react";
import type { PatientDirectoryDTO } from "@/actions/patient";
import type { DoctorDirectoryDTO } from "@/actions/doctor";
import type { DepartmentDTO } from "@/actions/department";
import type { AppointmentDTO } from "@/actions/appointment";
import { PatientsManager } from "@/components/admin/PatientsManager";
import { AppointmentsManager } from "@/components/appointments/AppointmentsManager";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatINR } from "@/lib/utils";

interface ReceptionistPortalClientProps {
  patients: PatientDirectoryDTO[];
  doctors: DoctorDirectoryDTO[];
  departments: DepartmentDTO[];
  appointments: AppointmentDTO[];
}

export function ReceptionistPortalClient({
  patients,
  doctors,
  departments,
  appointments,
}: ReceptionistPortalClientProps) {
  const [doctorSearch, setDoctorSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("ALL");

  const filteredDoctors = doctors.filter((doc) => {
    const matchesDept =
      deptFilter === "ALL" || doc.departmentId === deptFilter;
    const q = doctorSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      doc.name.toLowerCase().includes(q) ||
      doc.specialization.toLowerCase().includes(q) ||
      doc.departmentName.toLowerCase().includes(q);
    return matchesDept && matchesSearch;
  });

  const activeAppointments = appointments.filter((a) =>
    ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS"].includes(a.status)
  ).length;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase text-slate-500">
              Active Queue
            </p>
            <CalendarCheck className="h-5 w-5 text-clinical-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {activeAppointments}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Scheduled, confirmed &amp; checked-in
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase text-slate-500">
              Registered Patients
            </p>
            <Users className="h-5 w-5 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {patients.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Active patient directory records
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase text-slate-500">
              Available Doctors
            </p>
            <Stethoscope className="h-5 w-5 text-teal-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {doctors.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ready for front-desk scheduling
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase text-slate-500">
              Active Departments
            </p>
            <Building2 className="h-5 w-5 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {departments.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Clinical specialty units
          </p>
        </div>
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Appointment Booking, Check-In &amp; Rescheduling
          </h2>
          <p className="text-xs text-slate-500">
            Book conflict-free 30-minute slots, check patients in, reassign doctors, or mark no-shows
          </p>
        </div>
        <AppointmentsManager
          initialAppointments={appointments}
          doctors={doctors}
          patients={patients}
        />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Patient Registration &amp; Search
          </h2>
          <p className="text-xs text-slate-500">
            Register walk-in or telephone patients and update demographic details
          </p>
        </div>
        <PatientsManager
          initialPatients={patients}
          allowToggleActive={false}
        />
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Doctor &amp; Consultation Fee Directory
            </h2>
            <p className="text-xs text-slate-500">
              Quick lookup for front-desk inquiries
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={doctorSearch}
                onChange={(e) => setDoctorSearch(e.target.value)}
                placeholder="Search doctor or specialty..."
                className="rounded-xl border border-slate-200 py-1.5 pl-9 pr-3 text-sm outline-none focus:border-clinical-500"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-clinical-500"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filteredDoctors.length === 0 ? (
            <p className="col-span-full py-6 text-center text-sm text-slate-500">
              No active doctors match your query.
            </p>
          ) : (
            filteredDoctors.map((doc) => (
              <div
                key={doc.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">
                      Dr. {doc.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {doc.specialization}
                    </p>
                  </div>
                  <StatusBadge label={doc.departmentName} variant="blue" />
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
                  <span>{doc.qualification}</span>
                  <span className="font-mono font-semibold text-clinical-700">
                    {formatINR(doc.consultationFee)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
