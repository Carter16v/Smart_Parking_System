"use client";

import { useState, useEffect, useMemo } from "react";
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
  const [zoneQuery, setZoneQuery] = useState("");
  const [showZoneSuggestions, setShowZoneSuggestions] = useState(false);
  const [userId, setUserId] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [showUserSuggestions, setShowUserSuggestions] = useState(false);
  const [vehicleId, setVehicleId] = useState("");
  const [plateNumber, setPlateNumber] = useState("");
  const [vehicleQuery, setVehicleQuery] = useState("");
  const [showVehicleSuggestions, setShowVehicleSuggestions] = useState(false);
  const [showPlateSuggestions, setShowPlateSuggestions] = useState(false);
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
        if (Array.isArray(list) && list.length > 0 && !zoneId) {
          setZoneId(list[0].id);
          setZoneQuery(`${list[0].name} (${list[0].code})`);
        }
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

  const vehicleSuggestions = useMemo(() => {
    const q = vehicleQuery.trim().toLowerCase();
    if (!q) return vehicles.slice(0, 10);
    return vehicles
      .filter((v) => {
        const haystack = `${v.plateNumber} ${v.make ?? ""} ${v.model ?? ""}`.toLowerCase();
        return haystack.includes(q);
      })
      .slice(0, 10);
  }, [vehicleQuery, vehicles]);

  const plateSuggestions = useMemo(() => {
    const q = plateNumber.trim().toLowerCase();
    if (!q) return vehicles.slice(0, 10);
    return vehicles
      .filter((v) => {
        const haystack = `${v.plateNumber} ${v.make ?? ""} ${v.model ?? ""}`.toLowerCase();
        return haystack.includes(q);
      })
      .slice(0, 10);
  }, [plateNumber, vehicles]);

  const zoneSuggestions = useMemo(() => {
    const q = zoneQuery.trim().toLowerCase();
    if (!q) return zones.slice(0, 10);
    return zones
      .filter((z) => `${z.name} ${z.code}`.toLowerCase().includes(q))
      .slice(0, 10);
  }, [zoneQuery, zones]);

  const userSuggestions = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return users.slice(0, 10);
    return users
      .filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q))
      .slice(0, 10);
  }, [userQuery, users]);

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
    if (!zoneId.trim()) {
      setError("Please select a valid zone from the suggestions.");
      return;
    }
    if (!plateNumber.trim()) return;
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

      <div className={styles.sessionNewContent}>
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
            <div className={`${styles.sessionNewField} ${styles.sessionNewFieldWithAutocomplete}`}>
              <label htmlFor="zone">Zone</label>
              <div className={styles.sessionNewAutocomplete}>
                <input
                id="zone"
                type="text"
                value={zoneQuery}
                onFocus={() => setShowZoneSuggestions(true)}
                onBlur={() => {
                  window.setTimeout(() => setShowZoneSuggestions(false), 120);
                }}
                onChange={(e) => {
                  const value = e.target.value;
                  setZoneQuery(value);
                  setShowZoneSuggestions(true);
                  if (!value.trim()) {
                    setZoneId("");
                  }
                }}
                required
                placeholder="Search zone by name or code..."
                className={styles.sessionNewInput}
              />
                {showZoneSuggestions && zoneSuggestions.length > 0 && (
                  <div className={styles.sessionNewSuggestions}>
                    {zoneSuggestions.map((z) => (
                      <div
                        key={z.id}
                        className={styles.sessionNewSuggestion}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setZoneId(z.id);
                          setZoneQuery(`${z.name} (${z.code})`);
                          setShowZoneSuggestions(false);
                        }}
                      >
                        <div className={styles.sessionNewSuggestionPlate}>{z.code}</div>
                        <div className={styles.sessionNewSuggestionDetails}>{z.name}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className={`${styles.sessionNewField} ${styles.sessionNewFieldWithAutocomplete}`}>
              <label htmlFor="user">User</label>
              <div className={styles.sessionNewAutocomplete}>
                <input
                id="user"
                type="text"
                value={userQuery}
                onFocus={() => setShowUserSuggestions(true)}
                onBlur={() => {
                  window.setTimeout(() => setShowUserSuggestions(false), 120);
                }}
                onChange={(e) => {
                  const value = e.target.value;
                  setUserQuery(value);
                  setShowUserSuggestions(true);
                  if (!value.trim()) {
                    setUserId("");
                  }
                }}
                placeholder="Search user by name or email..."
                className={styles.sessionNewInput}
              />
                {showUserSuggestions && userSuggestions.length > 0 && (
                  <div className={styles.sessionNewSuggestions}>
                    {userSuggestions.map((u) => (
                      <div
                        key={u.id}
                        className={styles.sessionNewSuggestion}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setUserId(u.id);
                          setUserQuery(`${u.name} (${u.email})`);
                          setShowUserSuggestions(false);
                        }}
                      >
                        <div className={styles.sessionNewSuggestionPlate}>{u.name}</div>
                        <div className={styles.sessionNewSuggestionDetails}>{u.email}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className={`${styles.sessionNewField} ${styles.sessionNewFieldWithAutocomplete}`}>
              <label htmlFor="vehicle">Vehicle</label>
              <div className={styles.sessionNewAutocomplete}>
                <input
                id="vehicle"
                type="text"
                value={vehicleQuery}
                onFocus={() => setShowVehicleSuggestions(true)}
                onBlur={() => {
                  window.setTimeout(() => setShowVehicleSuggestions(false), 120);
                }}
                onChange={(e) => {
                  const value = e.target.value;
                  setVehicleQuery(value);
                  setShowVehicleSuggestions(true);
                  if (!value.trim()) {
                    setVehicleId("");
                  }
                }}
                placeholder="Search vehicle by plate, make, model..."
                className={styles.sessionNewInput}
              />
                {showVehicleSuggestions && vehicleSuggestions.length > 0 && (
                  <div className={styles.sessionNewSuggestions}>
                    {vehicleSuggestions.map((vehicle) => (
                      <div
                        key={vehicle.id}
                        className={styles.sessionNewSuggestion}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setVehicleId(vehicle.id);
                          setVehicleQuery(
                            `${vehicle.plateNumber}${
                              vehicle.make && vehicle.model ? ` (${vehicle.make} ${vehicle.model})` : ""
                            }`
                          );
                          setPlateNumber(vehicle.plateNumber);
                          if (vehicle.userId) {
                            setUserId(vehicle.userId);
                            const linkedUser = users.find((u) => u.id === vehicle.userId);
                            if (linkedUser) {
                              setUserQuery(`${linkedUser.name} (${linkedUser.email})`);
                            }
                          }
                          setShowVehicleSuggestions(false);
                        }}
                      >
                        <div className={styles.sessionNewSuggestionPlate}>{vehicle.plateNumber}</div>
                        <div className={styles.sessionNewSuggestionDetails}>
                          {vehicle.make && vehicle.model ? `${vehicle.make} ${vehicle.model}` : "Vehicle in system"}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className={`${styles.sessionNewField} ${styles.sessionNewFieldWithAutocomplete}`}>
              <label htmlFor="plate">Plate number</label>
              <div className={styles.sessionNewAutocomplete}>
                <input
                id="plate"
                type="text"
                value={plateNumber}
                onChange={(e) => {
                  const selectedPlate = e.target.value.toUpperCase();
                  setPlateNumber(selectedPlate);
                  setShowPlateSuggestions(true);

                  const matchingVehicle = vehicles.find((v) => v.plateNumber === selectedPlate);
                  if (matchingVehicle) {
                    setVehicleId(matchingVehicle.id);
                    setVehicleQuery(
                      `${matchingVehicle.plateNumber}${
                        matchingVehicle.make && matchingVehicle.model
                          ? ` (${matchingVehicle.make} ${matchingVehicle.model})`
                          : ""
                      }`
                    );
                    if (matchingVehicle.userId) {
                      setUserId(matchingVehicle.userId);
                      const linkedUser = users.find((u) => u.id === matchingVehicle.userId);
                      if (linkedUser) {
                        setUserQuery(`${linkedUser.name} (${linkedUser.email})`);
                      }
                    }
                  } else {
                    setVehicleId("");
                    setVehicleQuery("");
                  }
                }}
                onFocus={() => setShowPlateSuggestions(true)}
                onBlur={() => {
                  window.setTimeout(() => setShowPlateSuggestions(false), 120);
                }}
                required
                placeholder="Search/select plate number..."
                className={styles.sessionNewInput}
              />
                {showPlateSuggestions && plateSuggestions.length > 0 && (
                  <div className={styles.sessionNewSuggestions}>
                    {plateSuggestions.map((vehicle) => (
                      <div
                        key={vehicle.id}
                        className={styles.sessionNewSuggestion}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setPlateNumber(vehicle.plateNumber);
                          setVehicleId(vehicle.id);
                          setVehicleQuery(
                            `${vehicle.plateNumber}${
                              vehicle.make && vehicle.model ? ` (${vehicle.make} ${vehicle.model})` : ""
                            }`
                          );
                          if (vehicle.userId) {
                            setUserId(vehicle.userId);
                            const linkedUser = users.find((u) => u.id === vehicle.userId);
                            if (linkedUser) {
                              setUserQuery(`${linkedUser.name} (${linkedUser.email})`);
                            }
                          }
                          setShowPlateSuggestions(false);
                        }}
                      >
                        <div className={styles.sessionNewSuggestionPlate}>{vehicle.plateNumber}</div>
                        <div className={styles.sessionNewSuggestionDetails}>
                          {vehicle.make && vehicle.model ? `${vehicle.make} ${vehicle.model}` : "Vehicle in system"}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {plateNumber && vehicles.find((v) => v.plateNumber === plateNumber) && (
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
      </div>

      {zones.length === 0 && (
        <p className={styles.sessionNewEmpty}>No zones available. Add zones in the Zones section first.</p>
      )}
    </div>
  );
}
