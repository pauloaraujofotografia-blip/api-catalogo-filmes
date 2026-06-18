require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');

const app = express();

// Middleware obrigatório para ler JSON no corpo (body) dos pedidos
app.use(express.json());

// Configuração da Pool de ligação ao MySQL usando as variáveis do .env
const pool = mysql.createPool({
    host: process.env.DATABASE_HOST || 'localhost',
    port: process.env.DATABASE_PORT || 3306,
    user: process.env.DATABASE_USER || 'root',
    password: process.env.DATABASE_PASSWORD || '',
    database: process.env.DATABASE_NAME || 'catalogo_filmes',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// ==========================================
// ROTA 1: GET /api/estado (0.5 valores)
// ==========================================
app.get('/api/estado', (req, res) => {
    res.status(200).json({ mensagem: "API ativa" });
});

// =================================================================
// ROTA 2: GET /api/filmes - Listar todos os filmes/series (1.5 val)
// =================================================================
app.get('/api/filmes', async (req, res) => {
    try {
        // No mysql2/promise, o método query devolve um array: [linhas, metadados]
        // Usamos a desestruturação [rows] para apanhar apenas os registos da tabela
        const [rows] = await pool.query('SELECT * FROM filmes');

        return res.status(200).json(rows);
    } catch (erro) {
        console.error('Erro ao listar filmes:', erro);
        return res.status(500).json({ erro: 'Erro interno no servidor ao aceder à base de dados' });
    }
});

// =================================================================
// ROTA 3: GET /api/filmes/:id - Obter um filme/serie por ID (1.5 val)
// =================================================================
app.get('/api/filmes/:id', async (req, res) => {
    try {
        const idFilme = req.params.id;

        // Executa a consulta usando placeholders (?) para evitar SQL Injection
        const [rows] = await pool.query('SELECT * FROM filmes WHERE id = ?', [idFilme]);

        // Se o array rows estiver vazio, significa que o ID não existe
        if (rows.length === 0) {
            return res.status(404).json({ erro: 'Filme ou série não encontrado' });
        }

        // Devolve o primeiro (e único) resultado encontrado
        return res.status(200).json(rows[0]);
    } catch (erro) {
        console.error('Erro ao obter filme por ID:', erro);
        return res.status(500).json({ erro: 'Erro interno no servidor ao aceder à base de dados' });
    }
});

// =================================================================
// FUNÇÃO AUXILIAR: Validar os dados do Filme/Série
// =================================================================
function validarFilme(dados) {
    const { titulo, realizador, genero, ano, tipo, avaliacao } = dados;

    // 1. Validar titulo: obrigatório e mínimo 2 caracteres
    if (!titulo || typeof titulo !== 'string' || titulo.trim().length < 2) {
        return "titulo obrigatorio, com pelo menos 2 caracteres";
    }

    // 2. Validar realizador: obrigatório
    if (!realizador || typeof realizador !== 'string' || realizador.trim() === '') {
        return "realizador obrigatorio";
    }

    // 3. Validar genero: obrigatório e dentro da lista permitida
    const generosValidos = ['acao', 'comedia', 'drama', 'terror', 'ficcao', 'documentario', 'animacao', 'outro'];
    if (!genero || !generosValidos.includes(genero)) {
        return "genero obrigatorio e dentro da lista de generos validos";
    }

    // 4. Validar ano: obrigatório, número entre 1900 e o ano atual (2026)
    const anoAtual = new Date().getFullYear();
    if (!ano || typeof ano !== 'number' || ano < 1900 || ano > anoAtual) {
        return `ano obrigatorio, numero entre 1900 e o ano atual`;
    }

    // 5. Validar tipo: obrigatório, apenas 'filme' ou 'serie'
    if (!tipo || (tipo !== 'filme' && tipo !== 'serie')) {
        return "tipo obrigatorio, apenas filme ou serie";
    }

    // 6. Validar avaliacao: opcional, mas se existir deve estar entre 1 e 5
    if (avaliacao !== undefined && avaliacao !== null) {
        if (typeof avaliacao !== 'number' || avaliacao < 1 || avaliacao > 5) {
            return "avaliacao opcional, mas se existir deve estar entre 1 e 5";
        }
    }

    return null; // Dados 100% válidos
}

// =================================================================
// ROTA 4: POST /api/filmes - Criar um filme/serie (1.5 valores)
// =================================================================
app.post('/api/filmes', async (req, res) => {
    try {
        // Executa a validação dos dados recebidos
        const mensagemErro = validarFilme(req.body);
        if (mensagemErro) {
            return res.status(400).json({ erro: mensagemErro });
        }

        const { titulo, realizador, genero, ano, tipo, avaliacao, visto } = req.body;

        // Se 'visto' não for enviado, o padrão na BD costuma ser false (0), mas garantimos aqui
        const estadoVisto = visto === true ? 1 : 0;

        const querySQL = `
            INSERT INTO filmes (titulo, realizador, genero, ano, tipo, avaliacao, visto)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `;

        // Executa a inserção no MySQL
        const [result] = await pool.query(querySQL, [titulo, realizador, genero, ano, tipo, avaliacao || null, estadoVisto]);

        // O 'result.insertId' dá-nos o ID gerado automaticamente pelo MySQL
        const novoId = result.insertId;

        // Devolve o registo exatamente como foi criado com o status 201
        return res.status(201).json({
            id: novoId,
            titulo,
            realizador,
            genero,
            ano,
            tipo,
            avaliacao: avaliacao || null,
            visto: estadoVisto === 1
        });

    } catch (erro) {
        console.error('Erro ao criar filme:', erro);
        return res.status(500).json({ erro: 'Erro interno no servidor ao aceder à base de dados' });
    }
});

// =================================================================
// ROTA 5: PUT /api/filmes/:id - Atualizar um filme/serie completo (1.5 val)
// =================================================================
app.put('/api/filmes/:id', async (req, res) => {
    try {
        const idFilme = req.params.id;

        // 1. Verificar se o filme existe na base de dados
        const [existe] = await pool.query('SELECT id FROM filmes WHERE id = ?', [idFilme]);
        if (existe.length === 0) {
            return res.status(404).json({ erro: 'Filme ou série não encontrado' });
        }

        // 2. Validar os dados recebidos no body usando a nossa função auxiliar
        const mensagemErro = validarFilme(req.body);
        if (mensagemErro) {
            return res.status(400).json({ erro: mensagemErro });
        }

        const { titulo, realizador, genero, ano, tipo, avaliacao, visto } = req.body;
        const estadoVisto = visto === true ? 1 : 0;

        // 3. Executar o UPDATE na base de dados
        const querySQL = `
            UPDATE filmes 
            SET titulo = ?, realizador = ?, genero = ?, ano = ?, tipo = ?, avaliacao = ?, visto = ?
            WHERE id = ?
        `;

        await pool.query(querySQL, [titulo, realizador, genero, ano, tipo, avaliacao || null, estadoVisto, idFilme]);

        // 4. Devolver o filme atualizado com status 200
        return res.status(200).json({
            id: parseInt(idFilme),
            titulo,
            realizador,
            genero,
            ano,
            tipo,
            avaliacao: avaliacao || null,
            visto: estadoVisto === 1
        });

    } catch (erro) {
        console.error('Erro ao atualizar filme (PUT):', erro);
        return res.status(500).json({ erro: 'Erro interno no servidor ao aceder à base de dados' });
    }
});

// =================================================================
// ROTA 6: PATCH /api/filmes/:id/visto - Alternar estado visto (0.75 val)
// =================================================================
app.patch('/api/filmes/:id/visto', async (req, res) => {
    try {
        const idFilme = req.params.id;

        // 1. Procurar o filme para verificar se existe e obter o estado atual de 'visto'
        const [rows] = await pool.query('SELECT visto FROM filmes WHERE id = ?', [idFilme]);
        if (rows.length === 0) {
            return res.status(404).json({ erro: 'Filme ou série não encontrado' });
        }

        // O MySQL guarda booleans como 0 ou 1. Vamos alternar o valor:
        const estadoAtual = rows[0].visto; // pode ser 0, 1, ou null
        const novoEstadoVisto = estadoAtual == 1 ? 0 : 1;

        // 2. Atualizar apenas o campo 'visto' na base de dados
        await pool.query('UPDATE filmes SET visto = ? WHERE id = ?', [novoEstadoVisto, idFilme]);

        // 3. Procurar o registo completo atualizado para devolver na resposta
        const [filmeAtualizado] = await pool.query('SELECT * FROM filmes WHERE id = ?', [idFilme]);

        return res.status(200).json(filmeAtualizado[0]);
    } catch (erro) {
        console.error('Erro ao alternar estado visto (PATCH):', erro);
        return res.status(500).json({ erro: 'Erro interno no servidor ao aceder à base de dados' });
    }
});

// =================================================================
// ROTA 7: DELETE /api/filmes/:id - Apagar um filme/serie (0.75 val)
// =================================================================
app.delete('/api/filmes/:id', async (req, res) => {
    try {
        const idFilme = req.params.id;

        // 1. Verificar se o filme existe na base de dados
        const [rows] = await pool.query('SELECT id FROM filmes WHERE id = ?', [idFilme]);
        if (rows.length === 0) {
            return res.status(404).json({ erro: 'Filme ou série não encontrado' });
        }

        // 2. Apagar o registo
        await pool.query('DELETE FROM filmes WHERE id = ?', [idFilme]);

        // 3. Devolver o status 204 No Content (sem corpo de resposta, conforme o enunciado)
        return res.status(204).send();
    } catch (erro) {
        console.error('Erro ao apagar filme (DELETE):', erro);
        return res.status(500).json({ erro: 'Erro interno no servidor ao aceder à base de dados' });
    }
});

// ==========================================
// ARRANQUE DO SERVIDOR
// ==========================================
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Servidor a correr na porta ${PORT}`);
});