// Export jsPDF + autoTable as browser globals for the offline app bundle.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
window.jspdf = { jsPDF, autoTable };
