import React, { useMemo } from "react";

interface HealthMetric {
  label: string;
  value: number | string;
  unit: string;
}

interface StoredPdfData {
  pdfName: string;
  uploadDate: Date;
  metrics: HealthMetric[];
}

interface HealthMetricsPageProps {
  storedMetrics: StoredPdfData[];
  onClose: () => void;
}

export const HealthMetricsPage: React.FC<HealthMetricsPageProps> = ({ storedMetrics, onClose }) => {
  // Combine all metrics from all stored PDFs
  // If the same metric appears in multiple PDFs, we'll show the most recent one
  const allMetrics = useMemo(() => {
    const metricsMap = new Map<string, HealthMetric & { pdfName: string; uploadDate: Date }>();

    const sortedPdfs = [...storedMetrics].sort((a, b) => new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime());

    sortedPdfs.forEach((pdfData) => {
      pdfData.metrics.forEach((metric) => {
        if (!metricsMap.has(metric.label)) {
          metricsMap.set(metric.label, {
            ...metric,
            pdfName: pdfData.pdfName,
            uploadDate: pdfData.uploadDate instanceof Date ? pdfData.uploadDate : new Date(pdfData.uploadDate),
          });
        }
      });
    });

    return Array.from(metricsMap.values());
  }, [storedMetrics]);

  return (
    <div className="health-metrics-overlay">
      <div className="health-metrics-container">
        <div className="health-metrics-header">
          <h1 className="health-metrics-title">Health in Numbers</h1>
          <button type="button" className="health-metrics-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="health-metrics-content">
          {allMetrics.length === 0 ? (
            <div className="health-metrics-empty">
              <p className="health-metrics-empty-text">No medical values found in uploaded PDFs yet.</p>
              <p className="health-metrics-empty-subtext">Upload a PDF report and send a query to extract medical values.</p>
            </div>
          ) : (
            <div className="health-metrics-grid">
              {allMetrics.map((metric, index) => (
                <div key={index} className="health-metric-card">
                  <div className="health-metric-label">{metric.label}</div>
                  <div className="health-metric-value">{typeof metric.value === "number" && metric.value % 1 !== 0 ? metric.value.toFixed(1) : metric.value}</div>
                  <div className="health-metric-unit">{metric.unit}</div>
                  <div className="health-metric-source" title={metric.pdfName}>From: {metric.pdfName.length > 25 ? metric.pdfName.substring(0, 25) + "..." : metric.pdfName}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
