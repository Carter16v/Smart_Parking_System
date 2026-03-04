"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, type Zone, type ParkingSession } from "@/lib/api";
import styles from "./page.module.css";

export default function NewSessionPage() {
  const router = useRouter();
  const [zones, setZones] = useState<Zone[]>([]);
  const [users, setUsers] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [vehicles, setVehicles] = useState<Array<{ id: string; plateNumber: string; make?: string; model?: string; userId?: string }>>([]);
  
  const [zoneId, setZoneId] = useState("");
  const [userId, setUserId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [plateNumber, setPlateNumber] = useState("");
  const [startedAt, setStartedAt] = useState("");
  const [estimatedEndAt, setEstimatedEndAt] = useState("");
  const [estimatedDuration, setEstimatedDuration] = useState("");
  const [notes, setNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("unpaid");
  const [initialAmount, setInitialAmount] = useState("");
  
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  
  // Timer states
  const [currentTime, setCurrentTime] = useState(new Date());
  const [sessionStartTime, setSessionStartTime] = useState<Date | null>(null);
  const [sessionEndTime, setSessionEndTime] = useState<Date | null>(null);
  const [isSessionActive, setIsSessionActive] = useState(false);

  useEffect(() => {
    // Load zones
    api<Zone[]>("/api/zones")
      .then((list) => {
        setZones(Array.isArray(list) ? list : []);
        if (Array.isArray(list) && list.length > 0 && !zoneId) setZoneId(list[0].id);
      })
      .catch(() => setZones([]))
      .finally(() => setLoading(false));
    
    // Load users
    api<Array<{ id: string; name: string; email: string }>>("/api/users")
      .then((list) => {
        setUsers(Array.isArray(list) ? list : []);
      })
      .catch(() => setUsers([]));
    
    // Load vehicles from database
    api<Array<{ id: string; plateNumber: string; make?: string; model?: string; userId?: string }>>("/api/vehicles")
      .then((list) => {
        console.log("Vehicles loaded:", list);
        setVehicles(Array.isArray(list) ? list : []);
      })
      .catch((error) => {
        console.error("Failed to load vehicles:", error);
        setVehicles([]);
      });
  }, []);

  // Timer effect - updates current time every second
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Update session times when fields change
  useEffect(() => {
    if (startedAt) {
      const start = new Date(startedAt);
      setSessionStartTime(start);
      setIsSessionActive(start <= currentTime);
      
      // Calculate end time based on duration or estimated end time
      if (estimatedDuration) {
        const end = new Date(start.getTime() + parseInt(estimatedDuration) * 60000);
        setSessionEndTime(end);
      } else if (estimatedEndAt) {
        setSessionEndTime(new Date(estimatedEndAt));
      }
    } else {
      // Default to current time if no start time specified
      setSessionStartTime(currentTime);
      setIsSessionActive(true);
    }
  }, [startedAt, estimatedDuration, estimatedEndAt, currentTime]);

  // Helper functions for time calculations
  const getElapsedTime = () => {
    if (!sessionStartTime) return "00:00:00";
    const diff = currentTime.getTime() - sessionStartTime.getTime();
    if (diff < 0) return "00:00:00";
    
    const hours = Math.floor(diff / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  const getTimeRemaining = () => {
    if (!sessionEndTime) return null;
    const diff = sessionEndTime.getTime() - currentTime.getTime();
    if (diff <= 0) return "Time's up!";
    
    const hours = Math.floor(diff / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  const isTimeExpired = () => {
    if (!sessionEndTime) return false;
    return currentTime >= sessionEndTime;
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!zoneId.trim() || !plateNumber.trim()) return;
    setError("");
    setSubmitting(true);
    try {
      const body: any = {
        zoneId: zoneId.trim(),
        plateNumber: plateNumber.trim(),
      };
      
      // Add optional fields
      if (userId.trim()) body.userId = userId.trim();
      if (vehicleId.trim()) body.vehicleId = vehicleId.trim();
      if (startedAt.trim()) body.startedAt = new Date(startedAt).toISOString();
      if (estimatedEndAt.trim()) body.estimatedEndAt = new Date(estimatedEndAt).toISOString();
      if (estimatedDuration.trim()) body.estimatedDuration = parseInt(estimatedDuration);
      if (notes.trim()) body.notes = notes.trim();
      if (paymentMethod !== "unpaid") body.paymentMethod = paymentMethod;
      if (initialAmount.trim()) body.initialAmountCents = Math.round(parseFloat(initialAmount) * 100);
      
      await api<ParkingSession>("/api/sessions", {
        method: "POST",
        body: JSON.stringify(body),
      });
      router.push("/dashboard/sessions");
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : "Failed to create session");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className={styles.sessionNew}>
        <Link href="/dashboard/sessions" className={styles.sessionNewBack}>
          ← Back to sessions
        </Link>
        <div className={styles.sessionNewLoading}>
          <div className={styles.sessionNewLoadingSpinner} />
          <p>Loading zones…</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.sessionNew}>
      <Link href="/dashboard/sessions" className={styles.sessionNewBack}>
        ← Back to sessions
      </Link>

      <header className={styles.sessionNewHeader}>
        <h1 className={styles.sessionNewTitle}>Add new session</h1>
        <p className={styles.sessionNewSubtitle}>
          Register a vehicle that has started parking in a zone. The session will be created as active.
        </p>
      </header>

      {/* Timer Display */}
      <div className={styles.sessionNewTimer}>
        <div className={styles.sessionNewTimerSection}>
          <h3 className={styles.sessionNewTimerTitle}>Session Timer</h3>
          <div className={styles.sessionNewTimerDisplay}>
            <div className={styles.sessionNewTimerElapsed}>
              <span className={styles.sessionNewTimerLabel}>Elapsed Time</span>
              <span className={`${styles.sessionNewTimerValue} ${styles.sessionNewTimerElapsedValue}`}>
                {getElapsedTime()}
              </span>
            </div>
            {getTimeRemaining() && (
              <div className={styles.sessionNewTimerRemaining}>
                <span className={styles.sessionNewTimerLabel}>Time Remaining</span>
                <span className={`${styles.sessionNewTimerValue} ${
                  isTimeExpired() ? styles.sessionNewTimerExpired : styles.sessionNewTimerRemainingValue
                }`}>
                  {getTimeRemaining()}
                </span>
              </div>
            )}
          </div>
          {isTimeExpired() && (
            <div className={styles.sessionNewTimerExpiredAlert}>
              ⚠️ Time has elapsed! Session should be ended.
            </div>
          )}
        </div>
        <div className={styles.sessionNewTimerInfo}>
          <div className={styles.sessionNewTimerInfoItem}>
            <span className={styles.sessionNewTimerInfoLabel}>Status:</span>
            <span className={`${styles.sessionNewTimerInfoValue} ${
              isSessionActive ? styles.sessionNewTimerActive : styles.sessionNewTimerInactive
            }`}>
              {isSessionActive ? 'Active' : 'Scheduled'}
            </span>
          </div>
          <div className={styles.sessionNewTimerInfoItem}>
            <span className={styles.sessionNewTimerInfoLabel}>Current Time:</span>
            <span className={styles.sessionNewTimerInfoValue}>
              {currentTime.toLocaleTimeString()}
            </span>
          </div>
          {sessionStartTime && (
            <div className={styles.sessionNewTimerInfoItem}>
              <span className={styles.sessionNewTimerInfoLabel}>Start Time:</span>
              <span className={styles.sessionNewTimerInfoValue}>
                {sessionStartTime.toLocaleTimeString()}
              </span>
            </div>
          )}
          {sessionEndTime && (
            <div className={styles.sessionNewTimerInfoItem}>
              <span className={styles.sessionNewTimerInfoLabel}>End Time:</span>
              <span className={styles.sessionNewTimerInfoValue}>
                {sessionEndTime.toLocaleTimeString()}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className={styles.sessionNewCard}>
        <form onSubmit={handleSubmit} className={styles.sessionNewForm}>
          {error && (
            <div className={styles.sessionNewError} role="alert">
              {error}
            </div>
          )}

          <div className={styles.sessionNewFields}>
            <div className={styles.sessionNewField}>
              <label htmlFor="zone">Zone</label>
              <select
                id="zone"
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                required
                className={styles.sessionNewInput}
              >
                <option value="">Select zone</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} ({z.code})
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.sessionNewField}>
              <label htmlFor="user">User</label>
              <select
                id="user"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className={styles.sessionNewInput}
              >
                <option value="">Select user (optional)</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email})
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.sessionNewField}>
              <label htmlFor="vehicle">Vehicle</label>
              <select
                id="vehicle"
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className={styles.sessionNewInput}
              >
                <option value="">Select vehicle (optional)</option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.plateNumber} {vehicle.make && vehicle.model ? `(${vehicle.make} ${vehicle.model})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.sessionNewField}>
              <label htmlFor="plate">Plate number</label>
              <select
                id="plate"
                value={plateNumber}
                onChange={(e) => {
                  const selectedPlate = e.target.value;
                  setPlateNumber(selectedPlate);
                  
                  // Auto-populate vehicle if exact match found
                  const matchingVehicle = vehicles.find(v => v.plateNumber === selectedPlate);
                  if (matchingVehicle) {
                    setVehicleId(matchingVehicle.id);
                    // Auto-populate user if vehicle has owner
                    if (matchingVehicle.userId) {
                      setUserId(matchingVehicle.userId);
                    }
                  } else {
                    setVehicleId("");
                  }
                }}
                required
                className={styles.sessionNewInput}
              >
                <option value="">Select plate number</option>
                {vehicles.map((vehicle, index) => (
                  <option key={index} value={vehicle.plateNumber}>
                    {vehicle.plateNumber} {vehicle.make && vehicle.model ? `(${vehicle.make} ${vehicle.model})` : ''}
                  </option>
                ))}
              </select>
              {plateNumber && vehicles.find(v => v.plateNumber === plateNumber) && (
                <span className={styles.sessionNewSuccess}>
                  ✓ Vehicle found in system
                </span>
              )}
            </div>
          </div>

          <div className={styles.sessionNewFields}>
            <div className={styles.sessionNewField}>
              <label htmlFor="startedAt">Start time</label>
              <input
                id="startedAt"
                type="datetime-local"
                value={startedAt}
                onChange={(e) => setStartedAt(e.target.value)}
                className={styles.sessionNewInput}
              />
              <span className={styles.sessionNewHint}>Optional — leave empty to use current time</span>
            </div>

            <div className={styles.sessionNewField}>
              <label htmlFor="estimatedEndAt">Estimated end time</label>
              <input
                id="estimatedEndAt"
                type="datetime-local"
                value={estimatedEndAt}
                onChange={(e) => setEstimatedEndAt(e.target.value)}
                className={styles.sessionNewInput}
              />
              <span className={styles.sessionNewHint}>Optional — when vehicle is expected to leave</span>
            </div>

            <div className={styles.sessionNewField}>
              <label htmlFor="estimatedDuration">Estimated duration (minutes)</label>
              <input
                id="estimatedDuration"
                type="number"
                value={estimatedDuration}
                onChange={(e) => setEstimatedDuration(e.target.value)}
                placeholder="e.g. 60"
                className={styles.sessionNewInput}
              />
              <span className={styles.sessionNewHint}>Optional — helps with planning</span>
            </div>
          </div>

          <div className={styles.sessionNewFields}>
            <div className={styles.sessionNewField}>
              <label htmlFor="paymentMethod">Payment method</label>
              <select
                id="paymentMethod"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className={styles.sessionNewInput}
              >
                <option value="unpaid">Unpaid</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="app">App</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className={styles.sessionNewField}>
              <label htmlFor="initialAmount">Initial payment ($)</label>
              <input
                id="initialAmount"
                type="number"
                step="0.01"
                value={initialAmount}
                onChange={(e) => setInitialAmount(e.target.value)}
                placeholder="e.g. 5.00"
                className={styles.sessionNewInput}
              />
              <span className={styles.sessionNewHint}>Optional — collect payment upfront</span>
            </div>

            <div className={`${styles.sessionNewField} ${styles.sessionNewFieldFull}`}>
              <label htmlFor="notes">Notes</label>
              <textarea
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add any additional notes about this session..."
                rows={3}
                className={styles.sessionNewTextarea}
              />
              <span className={styles.sessionNewHint}>Optional — internal notes</span>
            </div>
          </div>

          <div className={styles.sessionNewActions}>
            <button
              type="submit"
              className={styles.sessionNewSubmit}
              disabled={submitting}
            >
              {submitting ? "Creating…" : "Create session"}
            </button>
            <Link href="/dashboard/sessions" className={styles.sessionNewCancel}>
              Cancel
            </Link>
          </div>
        </form>
      </div>

      {zones.length === 0 && (
        <p className={styles.sessionNewEmpty}>No zones available. Add zones in the Zones section first.</p>
      )}
    </div>
  );
}
